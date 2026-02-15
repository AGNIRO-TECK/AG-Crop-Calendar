"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, Loader2, Bot, Download, AlertTriangle, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import type { Crop, RegionName } from "@/lib/crop-data";
import { getPlantingAdvice, type PlantingAdviceOutput } from "@/ai/flows/ai-planting-advisor";
import React, { useState, useTransition } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import jsPDF from 'jspdf';
import 'jspdf-autotable'; // Ensure you have this for tables
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";

const FormSchema = z.object({
  region: z.string().nullable(),
  crop: z.string(),
  currentDate: z.date({
    required_error: "A date is required.",
  }),
});

interface AiAdvisorFormProps {
  selectedCrop: Crop;
  selectedRegion: RegionName | null;
}

const AdviceStatusBanner = ({ crop, selectedDate }: { crop: Crop; selectedDate: Date | undefined }) => {
    if (!selectedDate || !(selectedDate instanceof Date) || isNaN(selectedDate.getTime())) {
        return null; // Don't render if the date is invalid to prevent crash
    }
    const currentMonth = format(selectedDate, "MMM");
    const isPlantingMonth = crop.plantingMonths.includes(currentMonth);

    let status: "action" | "wait";
    let title: string;
    let message: string;

    if (isPlantingMonth) {
        status = "action";
        title = "Optimal Planting Window";
        message = `The selected date falls within a recommended planting month for ${crop.name}. It's a great time to plant, following the advice below.`;
    } else {
        status = "wait";
        title = "Preparation & Planning Phase";
        message = `The selected date is outside the typical planting window. Use this time for land preparation, securing inputs, and planning for the next planting season.`;
    }

    return (
        <Alert variant="default" className={cn(
            "mb-4",
            status === 'action' ? 'border-green-400 bg-green-50 text-green-800 [&>svg]:text-green-600 dark:border-green-600 dark:bg-green-950 dark:text-green-200 dark:[&>svg]:text-green-400' : 'border-amber-400 bg-amber-50 text-amber-800 [&>svg]:text-amber-600 dark:border-amber-950 dark:bg-amber-950 dark:text-amber-200 dark:[&>svg]:text-amber-400'
        )}>
            {status === 'action' ? <CheckCircle className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
            <AlertTitle className="font-semibold">{title}</AlertTitle>
            <AlertDescription className="text-xs">{message}</AlertDescription>
        </Alert>
    );
};


export function AiAdvisorForm({ selectedCrop, selectedRegion }: AiAdvisorFormProps) {
  const [isPending, startTransition] = useTransition();
  const [adviceResult, setAdviceResult] = useState<PlantingAdviceOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      region: selectedRegion,
      crop: selectedCrop.name,
      currentDate: new Date(),
    },
  });

  React.useEffect(() => {
    form.reset({
      region: selectedRegion,
      crop: selectedCrop.name,
      currentDate: new Date(),
    });
    setAdviceResult(null);
    setError(null);
  }, [selectedCrop, selectedRegion, form]);

  function onSubmit(data: z.infer<typeof FormSchema>) {
    setError(null);
    setAdviceResult(null);
    startTransition(async () => {
      try {
        const advice = await getPlantingAdvice({
          countryName: "Uganda",
          region: data.region || "", 
          crop: data.crop,
          currentDate: format(data.currentDate, "yyyy-MM-dd"),
        });
        setAdviceResult(advice);
      } catch (e) {
        console.error("Error getting AI advice:", e);
        setError(e instanceof Error ? e.message : "An unknown error occurred.");
      }
    });
  }

  const handleDownloadReportPdf = (advice: PlantingAdviceOutput, cropName: string, regionName: string | null, selectedDate: Date) => {
    const doc = new jsPDF() as any; // Use 'as any' to access autoTable
    const pageHeight = doc.internal.pageSize.height;
    const pageWidth = doc.internal.pageSize.width;
    const margin = 15;
    let y = margin;

    const addWrappedText = (text: string | string[], size: number, isBold = false, isItalic = false, currentY: number) => {
      doc.setFontSize(size);
      doc.setFont(undefined, isBold ? 'bold' : (isItalic ? 'italic' : 'normal'));
      const lines = Array.isArray(text) ? text.flatMap(item => doc.splitTextToSize(item, pageWidth - margin * 2)) : doc.splitTextToSize(text, pageWidth - margin * 2);
      
      lines.forEach((line: string) => {
        if (currentY > pageHeight - margin) {
          doc.addPage();
          currentY = margin;
        }
        doc.text(line, margin, currentY);
        currentY += (size / 2.83) * 1.2; // Line height factor
      });
      return currentY;
    };
    
    y = addWrappedText(`AI Planting Advisor Report: ${cropName}`, 18, true, false, y);
    y = addWrappedText(`Region: ${regionName || 'Uganda (General)'}, Date: ${format(selectedDate, "PPP")}`, 10, false, true, y);
    y += 8;

    const addSection = (title: string, content: any, type: 'text' | 'list' | 'object' | 'pest-table' | 'variety-table') => {
        if (y + 10 > pageHeight - margin) { doc.addPage(); y = margin; }
        y = addWrappedText(title, 14, true, false, y);
        
        if (type === 'text' && typeof content === 'string') {
            y = addWrappedText(content, 12, false, false, y);
        } else if (type === 'list' && Array.isArray(content)) {
            content.forEach(item => {
                const itemText = `• ${item.title ? `${item.title}: ` : ''}${item.details || item}`;
                y = addWrappedText(itemText, 12, false, false, y);
            });
        } else if (type === 'object' && typeof content === 'object') {
            Object.entries(content).forEach(([key, value]) => {
                const formattedKey = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
                y = addWrappedText(`${formattedKey}:`, 12, true, false, y);
                y = addWrappedText(value as string, 12, false, false, y);
            });
        } else if (type === 'variety-table' && Array.isArray(content)) {
            doc.autoTable({
                startY: y,
                head: [['Variety Name', 'Type', 'Maturity (Days)', 'Details']],
                body: content.map(v => [v.name, v.type, v.maturityDays || 'N/A', v.details]),
                theme: 'striped', headStyles: { fillColor: [22, 163, 74] },
            });
            y = doc.autoTable.previous.finalY + 10;
        } else if (type === 'pest-table' && Array.isArray(content)) {
            doc.autoTable({
                startY: y,
                head: [['Pest/Disease', 'Symptoms', 'Control Measures']],
                body: content.map(p => [p.name, p.symptoms, p.control]),
                theme: 'striped', headStyles: { fillColor: [22, 163, 74] },
            });
            y = doc.autoTable.previous.finalY + 10;
        }
        y += 6;
    };
    
    addSection("Introduction", advice.introduction, 'text');
    addSection("Current Season Analysis", advice.currentSeasonAnalysis, 'text');
    addSection("Variety Recommendations", advice.varietyRecommendations, 'variety-table');
    addSection("Soil Preparation", advice.soilPreparation, 'list');
    addSection("Planting Recommendations", advice.plantingRecommendations, 'object');
    if (advice.inSeasonManagement) {
      addSection("Weed Control", advice.inSeasonManagement.weedControl, 'object');
      addSection("Pest & Disease Management", advice.inSeasonManagement.pestAndDisease, 'pest-table');
      addSection("Top-Dressing Fertilizer", advice.inSeasonManagement.topDressing, 'object');
    }
    addSection("Post-Harvest Management", advice.postHarvest, 'object');

    const safeCropName = cropName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    doc.save(`AI_Report_${safeCropName}_${format(selectedDate, "yyyyMMdd")}.pdf`);
    toast({ title: "PDF Downloading", description: `AI Planting Report for ${cropName} should start downloading.` });
  };


  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <AdviceStatusBanner crop={selectedCrop} selectedDate={form.watch("currentDate")} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {selectedRegion !== null && form.getValues("region") !== null && (
            <FormField
                control={form.control}
                name="region"
                render={({ field }) => (
                <FormItem>
                    <FormLabel>Region</FormLabel>
                    <FormControl>
                    <Input {...field} value={field.value ?? ''} readOnly className="bg-muted/50" />
                    </FormControl>
                    <FormMessage />
                </FormItem>
                )}
            />
            )}
            <FormField
            control={form.control}
            name="crop"
            render={({ field }) => (
                <FormItem>
                <FormLabel>Crop</FormLabel>
                <FormControl>
                    <Input {...field} readOnly className="bg-muted/50" />
                </FormControl>
                <FormMessage />
                </FormItem>
            )}
            />
        </div>
        <FormField
          control={form.control}
          name="currentDate"
          render={({ field }) => (
            <FormItem className="flex flex-col">
              <FormLabel>Current Date</FormLabel>
              <Popover>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button
                      variant={"outline"}
                      className={cn(
                        "w-full pl-3 text-left font-normal",
                        !field.value && "text-muted-foreground"
                      )}
                    >
                      {field.value ? (
                        format(field.value, "PPP")
                      ) : (
                        <span>Pick a date</span>
                      )}
                      <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                    </Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={field.onChange}
                    disabled={(date) =>
                      date > new Date() || date < new Date("1900-01-01")
                    }
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              <FormDescription>
                Select the current date for tailored advice.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={isPending} className="w-full bg-accent hover:bg-accent/90 text-accent-foreground">
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Getting Advice...
            </>
          ) : (
            "Get Detailed Planting Advice"
          )}
        </Button>
      </form>

      {error && (
        <Alert variant="destructive" className="mt-6">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {adviceResult && (
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2">
                <Bot className="h-6 w-6 text-primary" />
                <h3 className="text-primary font-semibold text-xl">AI Planting Advisor Report</h3>
            </div>
            <Button
                variant="outline"
                size="sm"
                onClick={() => handleDownloadReportPdf(adviceResult, form.getValues("crop"), form.getValues("region"), form.getValues("currentDate"))}
                className="hover:bg-primary/10 hover:border-primary"
            >
                <Download className="mr-2 h-4 w-4" />
                Download PDF Report
            </Button>
          </div>
          <ScrollArea className="h-[400px] rounded-md border p-4 bg-card shadow-inner">
            <div className="space-y-6 text-sm">
                <Card>
                    <CardHeader><CardTitle>Introduction & Season Analysis</CardTitle></CardHeader>
                    <CardContent className="space-y-2">
                        <p className="text-muted-foreground">{adviceResult.introduction}</p>
                        <p className="text-muted-foreground font-medium">{adviceResult.currentSeasonAnalysis}</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>Variety Recommendations</CardTitle></CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Variety</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Maturity</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {adviceResult.varietyRecommendations.map(v => (
                                    <TableRow key={v.name}>
                                        <TableCell>
                                            <div className="font-medium">{v.name}</div>
                                            <div className="text-xs text-muted-foreground">{v.details}</div>
                                        </TableCell>
                                        <TableCell>{v.type}</TableCell>
                                        <TableCell>{v.maturityDays ? `${v.maturityDays} days` : 'N/A'}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
                
                <Card>
                    <CardHeader><CardTitle>Soil Preparation</CardTitle></CardHeader>
                    <CardContent>
                        <ol className="list-decimal list-outside space-y-3 pl-5">
                            {adviceResult.soilPreparation.map(s => (
                                <li key={s.step}>
                                    <span className="font-semibold">{s.title}:</span>
                                    <span className="text-muted-foreground ml-1">{s.details}</span>
                                </li>
                            ))}
                        </ol>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>Planting Recommendations</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                        <div><strong className="text-foreground">Optimal Time:</strong> <span className="text-muted-foreground">{adviceResult.plantingRecommendations.optimalTime}</span></div>
                        <div><strong className="text-foreground">Spacing:</strong> <span className="text-muted-foreground">{adviceResult.plantingRecommendations.spacing}</span></div>
                        <div><strong className="text-foreground">Depth:</strong> <span className="text-muted-foreground">{adviceResult.plantingRecommendations.depth}</span></div>
                        <Separator/>
                        <div><strong className="text-foreground">Basal Fertilizer:</strong> <span className="text-muted-foreground">{adviceResult.plantingRecommendations.basalFertilizer}</span></div>
                        <Alert variant="destructive" className="mt-2"><AlertTriangle className="h-4 w-4" /><AlertDescription className="text-xs">{adviceResult.plantingRecommendations.criticalNote}</AlertDescription></Alert>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>In-Season Management</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <div>
                            <h4 className="font-semibold mb-1">Weed Control</h4>
                            <p className="text-muted-foreground"><strong>Critical Period:</strong> {adviceResult.inSeasonManagement.weedControl.criticalPeriod}</p>
                            <p className="text-muted-foreground"><strong>Frequency:</strong> {adviceResult.inSeasonManagement.weedControl.frequency}</p>
                        </div>
                        <Separator/>
                         <div>
                            <h4 className="font-semibold mb-2">Pest & Disease Control</h4>
                            <Table>
                                <TableHeader>
                                <TableRow>
                                    <TableHead>Pest/Disease</TableHead>
                                    <TableHead>Symptoms</TableHead>
                                    <TableHead>Control</TableHead>
                                </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {adviceResult.inSeasonManagement.pestAndDisease.map(p => (
                                        <TableRow key={p.name}>
                                            <TableCell className="font-medium">{p.name}</TableCell>
                                            <TableCell>{p.symptoms}</TableCell>
                                            <TableCell>{p.control}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <Separator/>
                         <div>
                            <h4 className="font-semibold mb-1">Top-Dressing Fertilizer</h4>
                             <p className="text-muted-foreground"><strong>Timing:</strong> {adviceResult.inSeasonManagement.topDressing.timing}</p>
                             <p className="text-muted-foreground"><strong>Fertilizer:</strong> {adviceResult.inSeasonManagement.topDressing.fertilizer}</p>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>Post-Harvest Management</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                         <div><strong className="text-foreground">Expected Harvest:</strong> <span className="text-muted-foreground">{adviceResult.postHarvest.expectedHarvest}</span></div>
                         <div><strong className="text-foreground">Drying:</strong> <span className="text-muted-foreground">{adviceResult.postHarvest.drying}</span></div>
                         <div><strong className="text-foreground">Storage:</strong> <span className="text-muted-foreground">{adviceResult.postHarvest.storage}</span></div>
                    </CardContent>
                </Card>

            </div>
          </ScrollArea>
        </div>
      )}
    </Form>
  );
}
