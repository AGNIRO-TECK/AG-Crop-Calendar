
'use server';

/**
 * @fileOverview AI-powered planting advisor flow.
 *
 * - getPlantingAdvice - A function that provides planting advice based on country, region, crop, and date.
 * - PlantingAdviceInput - The input type for the getPlantingAdvice function.
 * - PlantingAdviceOutput - The return type for the getPlantingAdvice function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const PlantingAdviceInputSchema = z.object({
  countryName: z.string().describe('The country for which advice is needed.'),
  region: z
    .string()
    .describe(
      'The agricultural region within the specified country (e.g., Northern, Central for Uganda; Midwest for USA). This can be an empty string if the country has no defined regions in the system.'
    ),
  crop: z.string().describe('The crop for which advice is needed.'),
  currentDate: z
    .string()
    .describe('The current date in ISO format (YYYY-MM-DD).'),
});

export type PlantingAdviceInput = z.infer<typeof PlantingAdviceInputSchema>;

const PlantingAdviceOutputSchema = z.object({
  introduction: z.string().describe("A brief, encouraging introduction for the farmer based on their selections."),
  currentSeasonAnalysis: z.string().describe("An analysis of the current season based on the provided date (e.g., 'dry season, time for preparation' or 'rainy season, time to plant'). Explain what this means for the farmer's immediate actions."),
  
  varietyRecommendations: z.array(z.object({
    name: z.string().describe("Specific, real variety name, e.g., 'Longe 5' or 'Bazooka (UH 5354)'."),
    type: z.string().describe("The primary trait or type of the variety, e.g., 'Drought-Tolerant', 'High-Yielding Hybrid'."),
    maturityDays: z.number().optional().describe("The approximate number of days from planting to maturity, e.g., 115."),
    details: z.string().describe("A brief, helpful sentence about why this variety is recommended for the region.")
  })).describe("An array of 2-4 recommended crop varieties suitable for the specified region."),

  soilPreparation: z.array(z.object({
    step: z.number().describe("The sequential step number, e.g., 1, 2, 3."),
    title: z.string().describe("The title of the preparation step, e.g., 'First Ploughing', 'Add Organic Matter'."),
    details: z.string().describe("Clear, detailed instructions for completing this step of soil preparation.")
  })).describe("A step-by-step guide for soil preparation, presented as an array of objects."),

  plantingRecommendations: z.object({
    optimalTime: z.string().describe("The ideal planting window for the upcoming season, e.g., 'Aim to plant between late March and May'."),
    criticalNote: z.string().describe("A single, crucial warning or piece of advice about planting, e.g., 'CRITICAL: Do not plant in dry soil. Wait for the onset of reliable and consistent rains.'."),
    spacing: z.string().describe("The recommended spacing with exact numbers, e.g., '75cm between rows and 30cm between plants within a row.'."),
    depth: z.string().describe("The recommended planting depth with a specific range, e.g., '3-5cm. Plant shallower (3cm) in heavy clay soils and deeper (5cm) in sandy soils.'."),
    basalFertilizer: z.string().describe("Specific basal fertilizer recommendation, including the type (e.g., 'Diammonium Phosphate (DAP)'), application rate (e.g., '50kg per acre'), and application method.")
  }).describe("A set of detailed recommendations for the planting process itself."),

  inSeasonManagement: z.object({
    weedControl: z.object({
        criticalPeriod: z.string().describe("The most critical period for weeding after crop emergence."),
        frequency: z.string().describe("The recommended weeding frequency or practice.")
    }).describe("Specific advice on weed control."),
    pestAndDisease: z.array(z.object({
        name: z.string().describe("The common name of the pest or disease, e.g., 'Fall Armyworm', 'Maize Lethal Necrosis Disease (MLND)'."),
        symptoms: z.string().describe("Key symptoms to look for to identify the issue."),
        control: z.string().describe("Recommended, practical prevention or control measures a farmer can take.")
    })).describe("An array of 2-3 of the most common and significant pests and diseases for this crop in this region, including their symptoms and control methods."),
    topDressing: z.object({
        timing: z.string().describe("The specific time to apply top-dressing fertilizer, e.g., 'When the maize is about knee-high (around 4-6 weeks after planting).'."),
        fertilizer: z.string().describe("The recommended top-dressing fertilizer type and application rate, e.g., 'Urea at a rate of 50kg per acre.'")
    }).describe("Specific advice on top-dressing fertilizer application.")
  }).describe("Guidance for managing the crop during the growing season."),

  postHarvest: z.object({
    expectedHarvest: z.string().describe("The expected time from planting to harvest, e.g., '3-4 months, depending on the variety.'."),
    drying: z.string().describe("Specific instructions for proper drying to prevent post-harvest losses and aflatoxin contamination."),
    storage: z.string().describe("Best practices for safe, long-term storage, mentioning specific technologies if applicable (e.g., 'PICS bags').")
  }).describe("Detailed post-harvest handling and management tips to ensure crop quality and safety.")
});


export type PlantingAdviceOutput = z.infer<typeof PlantingAdviceOutputSchema>;

export async function getPlantingAdvice(
  input: PlantingAdviceInput
): Promise<PlantingAdviceOutput> {
  return plantingAdviceFlow(input);
}

const plantingAdvicePrompt = ai.definePrompt({
  name: 'plantingAdvicePrompt',
  model: 'gemini-pro',
  input: {schema: PlantingAdviceInputSchema},
  output: {schema: PlantingAdviceOutputSchema},
  prompt: `You are an expert agricultural advisor for Uganda. Your task is to provide a highly detailed, practical, and actionable guide for growing {{{crop}}} in the {{{region}}} region, based on the current date of {{{currentDate}}}.

Your response must be a single JSON object that strictly adheres to the provided 'PlantingAdviceOutputSchema'. Do not add extra fields or deviate from the structure. Populate every field with concrete, locally-relevant information for Uganda. Use specific, quantitative data wherever possible (e.g., "75cm x 30cm spacing", "Longe 5 variety", "50kg/acre DAP", "pH of 5.5-7.0").

Here is a breakdown of the required sections:

1.  **introduction**: Write a brief, encouraging introduction for the farmer.
2.  **currentSeasonAnalysis**: Based on the month of '{{{currentDate}}}', analyze the current agricultural season for the '{{{region}}}' region of Uganda. Clearly state if it is the dry season (time for preparation) or the rainy season (time for planting/management) and explain what this means for the farmer's immediate priorities.
3.  **varietyRecommendations**: Provide an array of 2-3 specific, real crop varieties suitable for {{{region}}}. For each variety object, you MUST include its 'name', its 'type' (e.g., Drought-Tolerant, High-Yielding Hybrid), its 'maturityDays' in numbers (e.g., 115), and brief 'details' on why it's a good choice.
4.  **soilPreparation**: Provide a step-by-step array of objects. Each object must have a 'step' number, a 'title' (e.g., 'First Ploughing'), and detailed 'details' for actions like land clearing, ploughing, adding organic matter, and soil testing.
5.  **plantingRecommendations**: Provide an object with specific details for:
    *   'optimalTime': The ideal planting window for the season (e.g., "late March to early May").
    *   'criticalNote': A crucial, standout warning, like "CRITICAL: Do not plant in dry soil. Wait for consistent rains."
    *   'spacing': Exact measurements in cm (e.g., "75cm between rows and 30cm between plants").
    *   'depth': Exact depth range in cm (e.g., "3-5 cm").
    *   'basalFertilizer': The specific fertilizer type (e.g., "Diammonium Phosphate (DAP)"), its application rate (e.g., "50kg per acre"), and the correct application method.
6.  **inSeasonManagement**: Provide an object containing:
    *   'weedControl': An object detailing the 'criticalPeriod' for weeding and the recommended 'frequency'.
    *   'pestAndDisease': An array of 2-3 objects for the most significant threats to {{{crop}}} in {{{region}}}. For each threat, provide its 'name', key 'symptoms' to look for, and practical 'control' measures.
    *   'topDressing': An object specifying the 'timing' (e.g., "at knee-high stage, 4-6 weeks after planting") and the specific 'fertilizer' and rate (e.g., "Urea at 50kg per acre").
7.  **postHarvest**: Provide an object with:
    *   'expectedHarvest': The typical time from planting to harvest.
    *   'drying': Specific instructions on how to dry the crop properly to avoid issues like aflatoxin.
    *   'storage': Best practices for safe storage, including specific technologies like "PICS bags on raised pallets."

Your advice must be professional, research-based, and directly useful to a farmer in Uganda. Do not use placeholder text. Every piece of advice should be actionable.
`,
});

const plantingAdviceFlow = ai.defineFlow(
  {
    name: 'plantingAdviceFlow',
    inputSchema: PlantingAdviceInputSchema,
    outputSchema: PlantingAdviceOutputSchema,
  },
  async input => {
    const {output} = await plantingAdvicePrompt(input);
    if (!output) {
      throw new Error("AI failed to generate advice. Output was null.");
    }
    // Basic validation to ensure all keys are present, even if some are empty strings/arrays
    const requiredKeys = Object.keys(PlantingAdviceOutputSchema.shape);
    for (const key of requiredKeys) {
      if (!(key in output)) {
        console.warn(`AI output missing key: ${key}. Setting to default based on schema.`);
        const fieldSchema = (PlantingAdviceOutputSchema.shape as any)[key];
        if (fieldSchema instanceof z.ZodObject) {
           (output as any)[key] = {}; // Default to empty object
        } else if (fieldSchema instanceof z.ZodArray) {
          (output as any)[key] = [];
        } else if (fieldSchema instanceof z.ZodString) {
          (output as any)[key] = "Information not provided by AI for this section.";
        } else {
           (output as any)[key] = null; // Or some other default
        }
      }
    }
    return output;
  }
);
