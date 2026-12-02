// The Guardian Open Platform (https://open-platform.theguardian.com). Optional:
// only used when EXPO_PUBLIC_GUARDIAN_API_KEY is set. Free developer keys allow
// about 1 call/second and 500 calls/day, so callers fetch one topic at a time
// and cache results.

export type GuardianStory = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: number;
};

// Guardian section or tag for each app topic.
const TOPIC_QUERY: Record<string, string> = {
  world: "section=world",
  business: "section=business",
  tech: "section=technology",
  health: "tag=society/health",
  science: "section=science",
  politics: "section=politics",
  climate: "tag=environment/climate-crisis",
  finance: "section=money",
  sports: "section=sport",
  culture: "section=culture",
  ai: "tag=technology/artificialintelligenceai",
  markets: "tag=business/stock-markets",
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
};

function toPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#?\w+);/g, (match, name: string) => {
      if (ENTITIES[name]) return ENTITIES[name];
      if (/^#\d+$/.test(name)) return String.fromCharCode(Number(name.slice(1)));
      return match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchGuardianTopic(
  topic: string,
  apiKey: string,
  pageSize = 10
): Promise<GuardianStory[]> {
  const filter = TOPIC_QUERY[topic];
  if (!filter) {
    return [];
  }

  const url =
    "https://content.guardianapis.com/search?" +
    `${filter}&page-size=${pageSize}&order-by=newest&show-fields=trailText` +
    `&api-key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      throw new Error("The Guardian rejected the API key (EXPO_PUBLIC_GUARDIAN_API_KEY).");
    }
    if (response.status === 429) {
      throw new Error("The Guardian rate limit was reached. Try again later.");
    }
    if (!response.ok) {
      throw new Error(`The Guardian answered HTTP ${response.status}.`);
    }

    const json = await response.json();
    const results: any[] = json?.response?.results;
    if (!Array.isArray(results)) {
      throw new Error(json?.response?.message || "Unexpected answer from The Guardian.");
    }

    return results
      .filter((r) => r && typeof r.webTitle === "string" && typeof r.webUrl === "string")
      .map((r) => {
        const published = Date.parse(r.webPublicationDate);
        return {
          id: `guardian:${r.id}`,
          title: toPlainText(r.webTitle),
          summary: toPlainText(r.fields?.trailText ?? "") || "Open the story to read more.",
          source: `The Guardian · ${r.sectionName ?? "News"}`,
          url: r.webUrl,
          publishedAt: Number.isFinite(published) ? published : Date.now(),
        };
      });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The Guardian took too long to answer.");
    }
    throw error instanceof Error ? error : new Error("Could not reach The Guardian.");
  } finally {
    clearTimeout(timeoutId);
  }
}
