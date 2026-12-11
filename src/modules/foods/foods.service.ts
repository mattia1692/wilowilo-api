import type { PrismaClient } from '@prisma/client';
import type { CustomFoodBody } from './foods.schema';

// ── Custom foods (personal food database) ──────────────────────────────────────

export async function getCustomFoods(prisma: PrismaClient, userId: string) {
  return prisma.customFood.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function upsertCustomFood(
  prisma: PrismaClient,
  userId: string,
  id: string,
  body: CustomFoodBody,
) {
  return prisma.customFood.upsert({
    where: { id },
    create: { id, userId, ...body },
    update: { ...body },
  });
}

export async function deleteCustomFood(prisma: PrismaClient, userId: string, id: string) {
  await prisma.customFood.deleteMany({ where: { id, userId } });
}

// ── Food search miss log ───────────────────────────────────────────────────────

export async function logSearchMiss(
  prisma: PrismaClient,
  query: string,
  commonCount: number,
  remoteCount: number,
) {
  await prisma.foodSearchMiss.create({
    data: { query: query.trim().toLowerCase().slice(0, 200), commonCount, remoteCount },
  });
}

// ── Saved meals (named collections of FoodItems) ───────────────────────────────

export async function getSavedMeals(prisma: PrismaClient, userId: string) {
  return prisma.savedMeal.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function upsertSavedMeal(
  prisma: PrismaClient,
  userId: string,
  id: string,
  name: string,
  items: object,
  servings = 1,
) {
  return prisma.savedMeal.upsert({
    where: { id },
    create: { id, userId, name, items, servings },
    update: { name, items, servings },
  });
}

export async function deleteSavedMeal(prisma: PrismaClient, userId: string, id: string) {
  await prisma.savedMeal.deleteMany({ where: { id, userId } });
}

// ── Wilo Foods API proxy ───────────────────────────────────────────────────────

const WFA_URL = process.env.WILO_FOODS_API_URL || 'https://wilo-foods-api-production.up.railway.app';
const WFA_KEY = process.env.WILO_FOODS_API_KEY || '';
const WFA_TIMEOUT = 3000;

const wfaCache = new Map<string, { data: unknown[]; ts: number }>();
const WFA_CACHE_TTL = 5 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of wfaCache) if (now - v.ts > WFA_CACHE_TTL) wfaCache.delete(k);
}, 10 * 60 * 1000);

interface WfaFood {
  display_name?: string;
  name: string;
  brand?: string;
  energy_kcal?: number;
  proteins_g?: number;
  carbs_g?: number;
  fats_g?: number;
  saturated_fats_g?: number;
  sugars_g?: number;
  fiber_g?: number;
  sodium_mg?: number;
  calcium_mg?: number;
  iron_mg?: number;
  potassium_mg?: number;
  magnesium_mg?: number;
  phosphorus_mg?: number;
  zinc_mg?: number;
  vitamin_c_mg?: number;
  vitamin_d_mcg?: number;
  vitamin_b12_mcg?: number;
  vitamin_a_mcg?: number;
  folate_mcg?: number;
  is_verified?: boolean;
  source?: string;
}

function wfaToOff(food: WfaFood) {
  return {
    product_name_it: food.display_name || food.name,
    product_name: food.name,
    brands: food.brand || undefined,
    nutriments: {
      'energy-kcal_100g': food.energy_kcal ?? 0,
      'proteins_100g': food.proteins_g ?? 0,
      'carbohydrates_100g': food.carbs_g ?? 0,
      'fat_100g': food.fats_g ?? 0,
      'saturated-fat_100g': food.saturated_fats_g ?? 0,
      'sugars_100g': food.sugars_g ?? 0,
      'fiber_100g': food.fiber_g ?? 0,
      'sodium_100mg': food.sodium_mg ?? 0,
      'calcium_100mg': food.calcium_mg ?? 0,
      'iron_100mg': food.iron_mg ?? 0,
      'potassium_100mg': food.potassium_mg ?? 0,
      'magnesium_100mg': food.magnesium_mg ?? 0,
      'phosphorus_100mg': food.phosphorus_mg ?? 0,
      'zinc_100mg': food.zinc_mg ?? 0,
      'vitamin_c_100mg': food.vitamin_c_mg ?? 0,
      'vitamin_d_100mcg': food.vitamin_d_mcg ?? 0,
      'vitamin_b12_100mcg': food.vitamin_b12_mcg ?? 0,
      'vitamin_a_100mcg': food.vitamin_a_mcg ?? 0,
      'folate_100mcg': food.folate_mcg ?? 0,
    },
    unique_scans_n: food.is_verified ? 100000 : (food.source === 'crea' ? 80000 : 10000),
  };
}

export async function wfaFetch(path: string): Promise<WfaFood[]> {
  const cached = wfaCache.get(path);
  if (cached && Date.now() - cached.ts < WFA_CACHE_TTL) return cached.data as WfaFood[];

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), WFA_TIMEOUT);
  try {
    const res = await fetch(`${WFA_URL}${path}`, {
      headers: { 'X-API-Key': WFA_KEY },
      signal: ac.signal,
    });
    if (!res.ok) return [];
    const json = await res.json() as { data?: unknown };
    const result: WfaFood[] = Array.isArray(json.data)
      ? json.data as WfaFood[]
      : (json.data ? [json.data as WfaFood] : []);
    wfaCache.set(path, { data: result, ts: Date.now() });
    return result;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFoods(q: string) {
  const enc = encodeURIComponent(q.trim());
  const foods = await wfaFetch(`/v1/foods/search?q=${enc}&limit=30`);
  return { products: foods.map(wfaToOff) };
}

export async function searchFoodsExtended(q: string) {
  const enc = encodeURIComponent(q.trim());
  const foods = await wfaFetch(`/v1/foods/search/extended?q=${enc}&limit=30`);
  return { products: foods.map(wfaToOff) };
}

export async function lookupBarcode(barcode: string) {
  const foods = await wfaFetch(`/v1/foods/barcode/${barcode}`);
  return { products: foods.map(wfaToOff) };
}

// ── Claude AI ─────────────────────────────────────────────────────────────────

const PHOTO_SYSTEM = 'Sei un nutrizionista. Analizza la foto del piatto e identifica tutti gli alimenti visibili. Stima i macronutrienti per ciascun alimento separatamente in base alle porzioni visibili. Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown. Struttura: {"items":[{"name":"nome breve","grams":numero,"kcal":numero,"protein":numero,"carbs":numero,"fat":numero,"satfat":numero,"fiber":numero,"ultra":boolean}]}. "grams" è la grammatura stimata della porzione; i valori nutrizionali si riferiscono a quella grammatura. Arrotonda tutti i valori a interi tranne satfat e fiber (1 decimale). Il campo "fiber" è OBBLIGATORIO: includi sempre una stima in grammi (es. verdure 2-5g, legumi 5-10g, cereali 2-4g, carne/pesce 0.0). "ultra" è true per cibi ultra-processati. Se non riesci a identificare alcun alimento, restituisci {"items":[]}.';

const MACRO_SYSTEM ='Sei un nutrizionista. Scomponi il pasto descritto nei suoi alimenti principali e stima i macronutrienti per ciascuno separatamente. Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown. Struttura: {"items":[{"name":"nome breve","grams":numero,"kcal":numero,"protein":numero,"carbs":numero,"fat":numero,"satfat":numero,"fiber":numero,"ultra":boolean}]}. "grams" è la grammatura stimata della porzione; i valori nutrizionali si riferiscono a quella grammatura. Arrotonda tutti i valori a interi tranne satfat e fiber (1 decimale). Il campo "fiber" è OBBLIGATORIO: includi sempre una stima in grammi (es. verdure 2-5g, legumi 5-10g, cereali 2-4g, carne/pesce 0.0). "ultra" è true per cibi ultra-processati. Se il pasto è un unico alimento indivisibile, restituisci un array con un solo elemento.';
const SUGGEST_SYSTEM = 'Sei un nutrizionista esperto. Ti vengono dati i macro rimanenti da raggiungere oggi. Suggerisci 3 opzioni di pasto o spuntino concrete e realistiche che aiutino a raggiungere quei valori. Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown. Struttura: {"suggestions":[{"name":"nome pasto","description":"descrizione breve e concreta","kcal":numero,"protein":numero,"carbs":numero,"fat":numero}]}';
const PLAN_SYSTEM = 'Sei un nutrizionista esperto. Ti vengono forniti obiettivi calorici e/o di macronutrienti, più eventuali preferenze o esclusioni alimentari. Suggerisci 3 pasti concreti e realistici che rispettino quei valori. Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown. Struttura: {"suggestions":[{"name":"nome pasto","description":"descrizione dettagliata con ingredienti e grammature","kcal":numero,"protein":numero,"carbs":numero,"fat":numero}]}';

async function callClaude(system: string, userMessage: string | unknown[]): Promise<unknown> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      system,
      messages: [{ role: 'user', content: userMessage }],
    }),
  });
  const data = await response.json() as { content?: { type: string; text: string }[] };
  const text = data.content?.find((b) => b.type === 'text')?.text || '{}';
  return JSON.parse(text.replace(/```json|```/g, '').trim());
}

export async function aiAnalyze(food: string) {
  return callClaude(MACRO_SYSTEM, food);
}

const INTENT_SYSTEM = `Sei un assistente intelligente per il tracciamento della salute. Analizza il testo in italiano e classifica l'intent dell'utente, poi estrai i dati strutturati in un'unica chiamata.

Intent possibili:
- "food": pasto, alimento, cibo (es. "colazione con uova e pane", "250g petto di pollo", "pizza margherita")
- "activity": attività fisica, allenamento, sport (es. "corsa 30 minuti", "palestra oggi", "nuoto 1 ora")
- "steps": conteggio di passi (es. "10000 passi", "ho fatto 8000 passi", "9500 step oggi")
- "weight": registrazione del peso corporeo (es. "pesato 78 kg", "oggi 76.5", "mi peso 80")
- "supplement": farmaco o integratore (es. "tachipirina 1000mg", "vitamina D 1000 UI", "magnesio 300mg")
- "bulk_day": giornata intera con macro globali aggregati, NON un pasto specifico (es. "giornata intera 2000 kcal 150g proteine", "oggi ho mangiato circa 1800 calorie e 120 proteine")

REGOLA DATE: ogni risposta deve includere "targetDateHint":"oggi"|"ieri"|"domani"|null.
- "domani" se il testo contiene "domani", "per domani", "tomorrow"
- "ieri" se contiene "ieri", "yesterday"
- "oggi" o null altrimenti

Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown.

Per "food":
{"intent":"food","targetDateHint":"oggi|ieri|domani|null","items":[{"name":"nome breve","grams":numero,"kcal":numero,"protein":numero,"carbs":numero,"fat":numero,"satfat":numero,"fiber":numero,"ultra":boolean}]}
Regole food: scomponi in alimenti principali; fiber OBBLIGATORIA; valori riferiti alle grammature specificate.

Per "activity":
{"intent":"activity","targetDateHint":"oggi|ieri|domani|null","type":"corsa|nuoto|ciclismo|camminata|palestra|yoga|stretching|calcio|basket|tennis|boxe|pilates|generico","duration":minuti_interi_o_null,"intensity":"leggera|media|intensa","note":"testo originale"}
Regole activity: duration null se non menzionata; intensità "media" come default.

Per "weight":
{"intent":"weight","targetDateHint":"oggi|ieri|domani|null","weight":numero_kg_float}

Per "supplement":
{"intent":"supplement","targetDateHint":"oggi|ieri|domani|null","kind":"farmaco|integratore","name":"nome prodotto","quantity":numero,"unit":"mg|ml|g"}
Regole supplement: kind "farmaco" se è un medicinale (tachipirina, ibuprofene, antibiotico ecc.), "integratore" altrimenti.

Per "steps":
{"intent":"steps","targetDateHint":"oggi|ieri|domani|null","count":numero_passi_interi}
Regole steps: usa SOLO quando il testo menziona esplicitamente passi/step (non attività sportive).

Per "bulk_day":
{"intent":"bulk_day","targetDateHint":"oggi|ieri|domani|null","kcal":numero,"protein":numero,"carbs":numero,"fat":numero,"fiber":numero}
Regole bulk_day: fiber 0 se non menzionata; usa solo se l'utente descrive l'intera giornata con macro aggregati.`;

export async function aiIntent(text: string, image?: string, mediaType?: string): Promise<unknown> {
  if (image) {
    const content = [
      { type: 'image', source: { type: 'base64', media_type: mediaType || 'image/jpeg', data: image } },
      { type: 'text', text },
    ];
    return callClaude(INTENT_SYSTEM, content);
  }
  return callClaude(INTENT_SYSTEM, text);
}

export async function aiAnalyzeUnified(
  food: string | undefined,
  images: { base64: string; mediaType: string }[] | undefined,
) {
  const hasImages = images && images.length > 0;
  const hasText = food && food.trim().length > 0;

  let userContent: unknown;
  if (hasImages) {
    const blocks: unknown[] = images.map((img) => ({
      type: 'image',
      source: { type: 'base64', media_type: img.mediaType, data: img.base64 },
    }));
    blocks.push({
      type: 'text',
      text: hasText
        ? `Analizza le foto e il seguente pasto: ${food}`
        : 'Analizza le foto e stima i valori nutrizionali degli alimenti visibili.',
    });
    userContent = blocks;
  } else {
    userContent = food!;
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1000,
      system: MACRO_SYSTEM,
      messages: [{ role: 'user', content: userContent }],
    }),
  });
  const data = await response.json() as { content?: { type: string; text: string }[] };
  const text = data.content?.find((b) => b.type === 'text')?.text || '{"items":[]}';
  return JSON.parse(text.replace(/```json|```/g, '').trim());
}

export async function aiAnalyzePhoto(image: string, mediaType: string) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1000,
      system: PHOTO_SYSTEM,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
          { type: 'text', text: 'Analizza questa foto e stima i valori nutrizionali degli alimenti visibili.' },
        ],
      }],
    }),
  });
  const data = await response.json() as { content?: { type: string; text: string }[] };
  const text = data.content?.find((b) => b.type === 'text')?.text || '{"items":[]}';
  return JSON.parse(text.replace(/```json|```/g, '').trim());
}

const SMART_SCAN_SYSTEM = `Analizza l'immagine e classifica il suo contenuto in una di queste categorie:
- "nutrition_label": una tabella nutrizionale o etichetta di un prodotto alimentare con valori per 100g (kcal, proteine, carboidrati, grassi, ecc.)
- "recipe": una ricetta scritta, una lista di ingredienti con quantità (es: "200g pasta, 100g pomodoro"), un menu con porzioni, o qualsiasi testo che elenca ingredienti con grammi/ml/unità
- "food": un singolo alimento fotografato (banana, petto di pollo, pane, formaggio, ecc.)
- "dish": un piatto o pasto composto fotografato (pasta, insalata, pizza, pranzo con più componenti, ecc.)
- "barcode": un codice a barre EAN/UPC visibile su un prodotto confezionato (senza tabella nutrizionale leggibile)
- "workout_plan": una scheda di allenamento scritta con esercizi, serie, ripetizioni
- "gym_session": il display di un macchinario da palestra con dati di sessione (calorie, tempo, distanza)
- "calorie_targets": un documento con obiettivi nutrizionali o prescrizione dietetica con macro/kcal
- "unknown": immagine non pertinente (paesaggi, persone, oggetti non alimentari, screenshot non correlati), troppo sfocata, o non riconoscibile

REGOLA FONDAMENTALE: se l'immagine NON riguarda cibo, alimentazione, allenamento o prodotti alimentari (es. paesaggi, selfie, animali, oggetti casuali, screenshot di app non correlate), rispondi SEMPRE con type "unknown" e data {}. Non descrivere mai il contenuto di immagini non pertinenti.

PRIORITÀ:
1. Se vedi una tabella nutrizionale con valori per 100g (kcal, proteine, carboidrati, grassi), classifica SEMPRE come "nutrition_label".
2. Se vedi ingredienti elencati con quantità (grammi, ml, cucchiai, pezzi ecc.), classifica come "recipe" anche se il testo è parziale.

Per il tipo "recipe":
- Estrai ogni ingrediente con nome, quantità numerica e unità di misura
- Stima le kcal per ogni ingrediente in base alla quantità (usa valori nutrizionali standard)
- Calcola i totali sommando tutti gli ingredienti
- Se non riesci a leggere bene le quantità, usa stime ragionevoli

Rispondi SOLO con JSON valido, nessun testo extra, nessun markdown.
{
  "type": "nutrition_label" | "recipe" | "food" | "dish" | "barcode" | "workout_plan" | "gym_session" | "calorie_targets" | "unknown",
  "label": "titolo breve in italiano (es: Barretta proteica, Petto di pollo, Pasta al pomodoro)",
  "description": "una frase in italiano che descrive cosa hai visto",
  "data": {
    per nutrition_label: { "name": "nome prodotto se visibile o null", "kcal": numero per 100g o null, "protein": numero per 100g o null, "carbs": numero per 100g o null, "fat": numero per 100g o null, "satfat": numero per 100g o null, "fiber": numero per 100g o null },
    per recipe: { "dish_name": "nome del piatto o null", "servings": numero porzioni o null, "ingredients": [{ "name": "nome ingrediente", "quantity": numero, "unit": "g|ml|pz|cucchiai|tazze|ecc", "kcal": numero stimato, "protein": numero stimato, "carbs": numero stimato, "fat": numero stimato, "fiber": numero stimato }], "total_kcal": numero, "total_protein": numero, "total_carbs": numero, "total_fat": numero },
    per food/dish: { "description": "ingredienti visibili e porzioni stimate" },
    per barcode: { "barcode": "codice numerico se leggibile, altrimenti null" },
    per workout_plan: { "description": "esercizi, serie, ripetizioni estratti" },
    per gym_session: { "activityType": "tipo attività in italiano", "durationMin": numero o null, "kcal": numero o null },
    per calorie_targets: { "kcal": numero o null, "protein": numero o null, "carbs": numero o null, "fat": numero o null },
    per unknown: {}
  }
}`;

export async function aiSmartScan(image: string, mediaType: string): Promise<unknown> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1400,
      system: SMART_SCAN_SYSTEM,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
          { type: 'text', text: 'Classifica questa immagine.' },
        ],
      }],
    }),
  });
  const data = await response.json() as { content?: { type: string; text: string }[] };
  const text = data.content?.find((b) => b.type === 'text')?.text || '{}';
  try {
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  } catch {
    return { type: 'unknown', label: 'Non riconosciuto', description: 'Impossibile analizzare l\'immagine', data: {} };
  }
}

export async function aiSuggest(remaining: { kcal: number; protein: number; carbs: number; fat: number }) {
  const msg = `Macro rimanenti da raggiungere oggi:\n- Calorie: ${remaining.kcal} kcal\n- Proteine: ${remaining.protein}g\n- Carboidrati: ${remaining.carbs}g\n- Grassi: ${remaining.fat}g\nSuggerisci 3 pasti o spuntini concreti e semplici da preparare.`;
  return callClaude(SUGGEST_SYSTEM, msg);
}

export async function aiPlan(params: { kcal: number; protein?: number; carbs?: number; fat?: number; notes?: string }) {
  let msg = `Obiettivi per il pasto:\n- Calorie: ${params.kcal} kcal`;
  if (params.protein) msg += `\n- Proteine: ${params.protein}g`;
  if (params.carbs) msg += `\n- Carboidrati: ${params.carbs}g`;
  if (params.fat) msg += `\n- Grassi: ${params.fat}g`;
  if (params.notes) msg += `\n\nPreferenze / esclusioni: ${params.notes}`;
  msg += '\n\nSuggerisci 3 pasti concreti che rispettino questi obiettivi.';
  return callClaude(PLAN_SYSTEM, msg);
}

// ── AI rate limit (in-memory, per userId) ─────────────────────────────────────

const RATE_LIMIT = 30;
const RATE_WINDOW = 60 * 60 * 1000;
const ratemap = new Map<string, { ts: number; count: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [uid, entry] of ratemap) {
    if (now - entry.ts > RATE_WINDOW) ratemap.delete(uid);
  }
}, RATE_WINDOW);

export function checkAiRate(userId: string): boolean {
  const now = Date.now();
  let entry = ratemap.get(userId);
  if (!entry || now - entry.ts > RATE_WINDOW) entry = { ts: now, count: 0 };
  entry.count++;
  ratemap.set(userId, entry);
  return entry.count <= RATE_LIMIT;
}
