import { z } from 'zod';

export const per100gSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  satfat: z.number(),
  fiber: z.number(),
  sugars: z.number().optional(),
  sodium: z.number().optional(),
  calcium_mg: z.number().optional(),
  iron_mg: z.number().optional(),
  potassium_mg: z.number().optional(),
  magnesium_mg: z.number().optional(),
  phosphorus_mg: z.number().optional(),
  zinc_mg: z.number().optional(),
  vitamin_c_mg: z.number().optional(),
  vitamin_d_mcg: z.number().optional(),
  vitamin_b12_mcg: z.number().optional(),
  vitamin_a_mcg: z.number().optional(),
  folate_mcg: z.number().optional(),
});

export const customFoodBodySchema = z.object({
  name: z.string().min(1),
  brand: z.string().optional(),
  per100g: per100gSchema,
});

export const idParamSchema = z.object({
  id: z.string().min(1),
});

export const aiAnalyzeSchema = z.object({
  food: z.string().min(1).max(500),
});

export const aiSuggestSchema = z.object({
  type: z.literal('suggest'),
  remaining: z.object({
    kcal: z.number(),
    protein: z.number(),
    carbs: z.number(),
    fat: z.number(),
  }),
});

export const aiPlanSchema = z.object({
  type: z.literal('plan'),
  kcal: z.number(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  notes: z.string().optional(),
});

export const aiPhotoSchema = z.object({
  image: z.string().min(1),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
});

export const aiUnifiedSchema = z.object({
  food: z.string().max(1000).optional(),
  images: z.array(z.object({
    base64: z.string().min(1),
    mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  })).max(5).optional(),
}).refine((d) => (d.food && d.food.trim().length > 0) || (d.images && d.images.length > 0), {
  message: 'Fornisci testo o almeno una foto',
});

export const aiSmartScanSchema = z.object({
  image: z.string().min(1),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
});

export const aiIntentSchema = z.object({
  text: z.string().min(1).max(1000),
  image: z.string().optional(),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
});

export type CustomFoodBody = z.infer<typeof customFoodBodySchema>;

export const savedMealBodySchema = z.object({
  name: z.string().min(1).max(100),
  items: z.array(z.record(z.unknown())),
  servings: z.number().int().min(1).max(99).optional().default(1),
});
