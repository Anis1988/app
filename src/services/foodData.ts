// USDA FoodData Central (https://fdc.nal.usda.gov/api-guide). Optional: only
// used when EXPO_PUBLIC_USDA_FDC_API_KEY is set (free key from api.data.gov).

export type FoodMatch = {
  id: string;
  name: string;
  brand?: string;
  kcalPer100g: number;
  serving?: { size: number; unit: string; label?: string; kcal: number };
};

// Energy in kcal: "Energy" (1008), then the Atwater variants Foundation foods use.
const ENERGY_IDS = [1008, 2047, 2048];

function energyKcal(nutrients: any[]): number | null {
  for (const id of ENERGY_IDS) {
    const hit = nutrients.find(
      (n) => n?.nutrientId === id && String(n?.unitName).toUpperCase() === "KCAL"
    );
    if (hit && Number.isFinite(hit.value)) {
      return hit.value;
    }
  }
  return null;
}

function titleCase(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function searchFoods(query: string, apiKey: string): Promise<FoodMatch[]> {
  const url =
    "https://api.nal.usda.gov/fdc/v1/foods/search?" +
    `query=${encodeURIComponent(query)}&pageSize=12` +
    `&dataType=${encodeURIComponent("Foundation,SR Legacy,Survey (FNDDS),Branded")}` +
    `&api_key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      throw new Error("USDA rejected the API key (EXPO_PUBLIC_USDA_FDC_API_KEY).");
    }
    if (response.status === 429) {
      throw new Error("USDA rate limit reached. Try again in a while.");
    }
    if (!response.ok) {
      throw new Error(`USDA answered HTTP ${response.status}.`);
    }

    const json = await response.json();
    const foods: any[] = Array.isArray(json?.foods) ? json.foods : [];
    const matches: FoodMatch[] = [];
    for (const food of foods) {
      const kcal = energyKcal(Array.isArray(food?.foodNutrients) ? food.foodNutrients : []);
      if (kcal === null || typeof food?.description !== "string") continue;
      const match: FoodMatch = {
        id: String(food.fdcId),
        name: titleCase(food.description),
        brand: food.brandName || food.brandOwner || undefined,
        kcalPer100g: Math.round(kcal),
      };
      const size = Number(food.servingSize);
      const unit = String(food.servingSizeUnit ?? "").toLowerCase();
      if (Number.isFinite(size) && size > 0 && (unit === "g" || unit === "ml")) {
        match.serving = {
          size,
          unit,
          label: food.householdServingFullText || undefined,
          kcal: Math.round((kcal * size) / 100),
        };
      }
      matches.push(match);
      if (matches.length >= 8) break;
    }
    return matches;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("USDA took too long to answer.");
    }
    throw error instanceof Error ? error : new Error("Could not reach USDA FoodData Central.");
  } finally {
    clearTimeout(timeoutId);
  }
}
