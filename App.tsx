import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { APP_KEYS, isEmailJsConfigured } from "./src/config/keys";
import { KEY_LIST } from "./src/config/keyList";
import { fetchGuardianTopic } from "./src/services/guardianNews";
import { FoodMatch, searchFoods } from "./src/services/foodData";

// Alert.alert is a no-op in react-native-web, so on web fall back to window.alert.
function notify(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && typeof window.alert === "function") {
      window.alert(`${title}\n\n${message}`);
    }
    return;
  }
  Alert.alert(title, message);
}

const USE_NATIVE_DRIVER = Platform.OS !== "web";

let foodLogSeq = 0;

type TabKey = "news" | "finance" | "calories" | "settings";

type NewsCategory =
  | "world"
  | "business"
  | "tech"
  | "health"
  | "science"
  | "politics"
  | "climate"
  | "finance"
  | "sports"
  | "culture"
  | "ai"
  | "markets";

type NewsItem = {
  id: string;
  category: NewsCategory;
  title: string;
  summary: string;
  source: string;
  minutesAgo: number;
  major: boolean;
  url?: string;
};

type LiveTopic = { items: NewsItem[]; fetchedAt: number };

const LIVE_NEWS_TTL_MS = 10 * 60 * 1000;
const GUARDIAN_GAP_MS = 1100; // free keys allow about 1 call per second
const MAJOR_WITHIN_MINUTES = 180; // live stories this recent count as "major"

function formatAge(minutes: number): string {
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

function openLink(url: string) {
  Linking.openURL(url).catch(() => notify("Could not open link", url));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type NewsSection = {
  topic: NewsCategory;
  title: string;
  data: NewsItem[];
};

type ExpensePoint = {
  day: string;
  amount: number;
};

type SubscriptionItem = {
  name: string;
  amount: number;
};

type FoodLog = {
  id: string;
  name: string;
  calories: number;
  meal: string;
};

const TOPICS: NewsCategory[] = [
  "world",
  "business",
  "tech",
  "health",
  "science",
  "politics",
  "climate",
  "finance",
  "sports",
  "culture",
  "ai",
  "markets",
];

const TOPIC_LABELS: Record<NewsCategory, string> = {
  world: "World",
  business: "Business",
  tech: "Tech",
  health: "Health",
  science: "Science",
  politics: "Politics",
  climate: "Climate",
  finance: "Finance",
  sports: "Sports",
  culture: "Culture",
  ai: "AI",
  markets: "Markets",
};

const TOPIC_THEMES: Record<NewsCategory, string> = {
  world: "cross-border security and energy collaboration",
  business: "global commerce and supply chain momentum",
  tech: "next-generation mobile and cloud infrastructure",
  health: "preventive medicine and digital care access",
  science: "space, biotech, and lab innovation breakthroughs",
  politics: "public policy and election strategy updates",
  climate: "resilience projects and emissions transition",
  finance: "household budgeting and banking product shifts",
  sports: "league performance and athlete analytics",
  culture: "creative industry and audience behavior shifts",
  ai: "agentic systems and model deployment safety",
  markets: "equity, rates, and commodities volatility",
};

const NEWS_SOURCES = [
  "PulseWire",
  "Nova Desk",
  "Civic Stream",
  "Atlas Brief",
  "Signal Daily",
  "Frontline Report",
  "Metro Ledger",
  "Skyline News",
  "Quantum Post",
  "Global Watch",
];

const TITLE_PATTERNS = [
  "Breaking: {topic} leaders announce accelerated roadmap",
  "Analysts flag major shift in {topic} outlook",
  "New briefing reveals hidden pressure points in {topic}",
  "Regional update: {topic} policy enters high-impact phase",
  "Rapid response teams deployed after {topic} warning",
  "Insiders predict stronger momentum across {topic} sector",
  "Early data suggests turning point for {topic} performance",
  "Strategic talks reshape near-term {topic} direction",
  "Emergency meeting called as {topic} tensions rise",
  "Long-range forecast upgrades confidence in {topic} recovery",
];

const SUMMARY_PATTERNS = [
  "Officials published a short brief confirming measured action over the next 72 hours, with direct impact expected across {theme}.",
  "A coordinated plan is now active and focuses on near-term stability while keeping long-term targets for {theme} intact.",
  "Experts noted strong sentiment change after today's update, and stakeholders are preparing rapid adjustments around {theme}.",
  "The latest release highlighted both risk and opportunity, with most participants prioritizing speed, transparency, and resilience for {theme}.",
  "Decision-makers confirmed phased execution to reduce volatility and improve predictability in {theme} for households and organizations.",
  "Multiple institutions aligned on a common framework designed to lower disruption and improve outcomes linked to {theme}.",
  "The new package includes immediate safeguards and a second wave of action that could materially reshape {theme} before quarter-end.",
  "Public reaction remains strong, while advisory groups indicate the most probable scenario is steady progression in {theme}.",
  "The report's headline metric outperformed forecasts, reinforcing confidence in the current direction for {theme}.",
  "Monitoring teams expect additional clarification soon, but the immediate signal points to higher activity in {theme}.",
];

function buildNewsLibrary(): Record<NewsCategory, NewsItem[]> {
  return TOPICS.reduce((acc, topic, topicIndex) => {
    const items: NewsItem[] = Array.from({ length: 10 }).map((_, i) => {
      const title = TITLE_PATTERNS[i].replace("{topic}", TOPIC_LABELS[topic]);
      const summary = SUMMARY_PATTERNS[(i + topicIndex) % SUMMARY_PATTERNS.length].replace(
        "{theme}",
        TOPIC_THEMES[topic]
      );
      return {
        id: `${topic}-${i + 1}`,
        category: topic,
        title,
        summary,
        source: NEWS_SOURCES[(i + topicIndex) % NEWS_SOURCES.length],
        minutesAgo: (i + 1) * 9,
        major: i % 3 === 0,
      };
    });
    acc[topic] = items;
    return acc;
  }, {} as Record<NewsCategory, NewsItem[]>);
}

const NEWS_LIBRARY = buildNewsLibrary();

const DAILY_EXPENSES: ExpensePoint[] = [
  { day: "Mon", amount: 42 },
  { day: "Tue", amount: 36 },
  { day: "Wed", amount: 58 },
  { day: "Thu", amount: 29 },
  { day: "Fri", amount: 74 },
  { day: "Sat", amount: 51 },
  { day: "Sun", amount: 33 },
];

const SUBSCRIPTIONS: SubscriptionItem[] = [
  { name: "Music", amount: 9.99 },
  { name: "Video", amount: 14.99 },
  { name: "Cloud", amount: 4.99 },
  { name: "Fitness", amount: 12.49 },
];

const INITIAL_FOOD_LOGS: FoodLog[] = [
  { id: "f1", name: "Oatmeal", calories: 250, meal: "Breakfast" },
  { id: "f2", name: "Chicken Bowl", calories: 620, meal: "Lunch" },
  { id: "f3", name: "Yogurt", calories: 140, meal: "Snack" },
];

async function sendEmailNotification(
  subject: string,
  message: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isEmailJsConfigured) {
    return {
      ok: false,
      error:
        "EmailJS is not configured. Set EXPO_PUBLIC_EMAILJS_SERVICE_ID, EXPO_PUBLIC_EMAILJS_TEMPLATE_ID and EXPO_PUBLIC_EMAILJS_PUBLIC_KEY in .env.local (see .env.example), then restart Expo.",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  const payload = {
    service_id: APP_KEYS.emailJs.serviceId,
    template_id: APP_KEYS.emailJs.templateId,
    user_id: APP_KEYS.emailJs.publicKey,
    template_params: {
      from_name: APP_KEYS.emailJs.fromName,
      to_email: APP_KEYS.emailJs.toEmail,
      subject,
      message,
    },
  };

  try {
    const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      return { ok: true };
    }

    const errorText = await response.text();
    const normalizedError = errorText.trim();
    return {
      ok: false,
      error: normalizedError || `HTTP ${response.status}`,
    };
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, error: "Email request timed out. Check your connection and try again." };
    }
    const fallback = "Network request failed.";
    const messageText = error instanceof Error ? error.message : fallback;
    return { ok: false, error: messageText || fallback };
  } finally {
    clearTimeout(timeoutId);
  }
}

function SectionCard(props: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{props.title}</Text>
      {props.children}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const { width: screenWidth } = useWindowDimensions();
  const heroAnim = useRef(new Animated.Value(0)).current;
  const listAnim = useRef(new Animated.Value(0)).current;
  const [activeTab, setActiveTab] = useState<TabKey>("news");
  const [connectedToPlaid, setConnectedToPlaid] = useState(false);
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(true);
  const [foodName, setFoodName] = useState("");
  const [foodCalories, setFoodCalories] = useState("");
  const [foodMeal, setFoodMeal] = useState("Dinner");
  const [foodLogs, setFoodLogs] = useState<FoodLog[]>(INITIAL_FOOD_LOGS);
  const [preferredCategories, setPreferredCategories] = useState<NewsCategory[]>([
    "world",
    "tech",
    "markets",
  ]);
  const [storiesPerTopic, setStoriesPerTopic] = useState<5 | 8 | 10>(8);
  const [newsQuery, setNewsQuery] = useState("");
  const [onlyMajor, setOnlyMajor] = useState(false);
  const [sendingStoryId, setSendingStoryId] = useState<string | null>(null);
  const [sendingAlert, setSendingAlert] = useState(false);
  const guardianKey = APP_KEYS.news.guardianApiKey;
  const [liveNews, setLiveNews] = useState<Partial<Record<NewsCategory, LiveTopic>>>({});
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const liveNewsRef = useRef<Partial<Record<NewsCategory, LiveTopic>>>({});
  const liveInFlight = useRef(new Set<NewsCategory>());
  const nextGuardianSlot = useRef(0);
  const guardianKeyRejected = useRef(false);
  const usdaKey = APP_KEYS.food.usdaApiKey;
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodMatch[] | null>(null);
  const [foodSearching, setFoodSearching] = useState(false);
  const [foodError, setFoodError] = useState<string | null>(null);
  const foodSearchSeq = useRef(0);

  // Optional live headlines from The Guardian, one topic at a time (rate limit), cached 10 min.
  useEffect(() => {
    if (!guardianKey || activeTab !== "news" || guardianKeyRejected.current) {
      return;
    }
    const storeLive = (topic: NewsCategory, entry: LiveTopic) => {
      liveNewsRef.current = { ...liveNewsRef.current, [topic]: entry };
      setLiveNews(liveNewsRef.current);
    };
    const now = Date.now();
    const due = preferredCategories.filter((topic) => {
      const cached = liveNewsRef.current[topic];
      const fresh = cached && now - cached.fetchedAt < LIVE_NEWS_TTL_MS;
      return !fresh && !liveInFlight.current.has(topic);
    });
    if (due.length === 0) {
      return;
    }

    let cancelled = false;
    (async () => {
      setLiveLoading(true);
      for (const topic of due) {
        if (cancelled || guardianKeyRejected.current) break;
        if (liveInFlight.current.has(topic)) continue;
        liveInFlight.current.add(topic);
        try {
          // Reserve the next free slot before waiting, so overlapping runs stay 1 call/second.
          const slot = Math.max(Date.now(), nextGuardianSlot.current);
          nextGuardianSlot.current = slot + GUARDIAN_GAP_MS;
          if (slot > Date.now()) await wait(slot - Date.now());
          if (guardianKeyRejected.current) break;
          const stories = await fetchGuardianTopic(topic, guardianKey);
          const fetchedAt = Date.now();
          const items: NewsItem[] = stories.map((story) => {
            const minutesAgo = Math.max(0, Math.round((fetchedAt - story.publishedAt) / 60000));
            return {
              id: story.id,
              category: topic,
              title: story.title,
              summary: story.summary,
              source: story.source,
              minutesAgo,
              major: minutesAgo <= MAJOR_WITHIN_MINUTES,
              url: story.url,
            };
          });
          storeLive(topic, { items, fetchedAt });
          setLiveError(null);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Live news failed.";
          setLiveError(message);
          if (message.includes("rejected the API key")) {
            guardianKeyRejected.current = true;
          }
          // Remember the failure for this topic so it is not retried until the cache expires.
          storeLive(topic, { items: liveNewsRef.current[topic]?.items ?? [], fetchedAt: Date.now() });
        } finally {
          liveInFlight.current.delete(topic);
        }
      }
      if (!cancelled) setLiveLoading(false);
    })();

    return () => {
      cancelled = true;
      setLiveLoading(false);
    };
  }, [guardianKey, activeTab, preferredCategories]);

  const newsSections = useMemo(() => {
    const query = newsQuery.trim().toLowerCase();

    return preferredCategories
      .map((topic) => {
        const live = liveNews[topic]?.items;
        let items = (live && live.length > 0 ? live : NEWS_LIBRARY[topic]).slice(0, storiesPerTopic);

        if (onlyMajor) {
          items = items.filter((item) => item.major);
        }

        if (query) {
          items = items.filter((item) => {
            const indexText = `${item.title} ${item.summary} ${item.source}`.toLowerCase();
            return indexText.includes(query);
          });
        }

        return {
          topic,
          title: `${TOPIC_LABELS[topic]} Pulse (${items.length} stories)`,
          data: items,
        } satisfies NewsSection;
      })
      .filter((section) => section.data.length > 0);
  }, [preferredCategories, storiesPerTopic, onlyMajor, newsQuery, liveNews]);

  const filteredNews = useMemo(() => {
    return newsSections.flatMap((section) => section.data);
  }, [newsSections]);

  const majorNews = useMemo(() => filteredNews.filter((item) => item.major), [filteredNews]);

  useEffect(() => {
    if (activeTab !== "news") {
      return;
    }

    heroAnim.setValue(0);
    listAnim.setValue(0);
    Animated.parallel([
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 280,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(listAnim, {
        toValue: 1,
        duration: 380,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [activeTab, heroAnim, listAnim]);

  const weeklyTotal = useMemo(
    () => DAILY_EXPENSES.reduce((sum, item) => sum + item.amount, 0),
    []
  );
  const monthlySubscriptionTotal = useMemo(
    () => SUBSCRIPTIONS.reduce((sum, item) => sum + item.amount, 0),
    []
  );
  const totalCalories = useMemo(
    () => foodLogs.reduce((sum, item) => sum + item.calories, 0),
    [foodLogs]
  );

  const maxExpense = Math.max(...DAILY_EXPENSES.map((item) => item.amount));

  function toggleCategory(category: NewsCategory) {
    setPreferredCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  }

  async function handleMajorNewsAlert() {
    if (sendingAlert) {
      return;
    }
    if (majorNews.length === 0) {
      notify("No Major News", "No major news found for your selected preferences.");
      return;
    }

    const topStory = majorNews[0];
    notify("Major News Alert", `${topStory.title}\n\n${topStory.summary}`);

    if (!emailAlertsEnabled) {
      return;
    }

    setSendingAlert(true);
    try {
      const result = await sendEmailNotification(
        `Major News: ${topStory.title}`,
        `${topStory.summary}\n\nSource category: ${topStory.category}`
      );

      if (result.ok) {
        notify("EmailJS", "Email notification sent successfully.");
      } else {
        const normalized = (result.error || "").toLowerCase();
        const blockedForRuntime =
          normalized.includes("non-browser") ||
          normalized.includes("non browser") ||
          normalized.includes("browser applications");
        const detail =
          blockedForRuntime
            ? "Enable non-browser API access in EmailJS dashboard: Account > Security > Allow API for non-browser applications."
            : result.error ||
              "Email send failed. Check the EmailJS values in .env.local (see .env.example).";
        notify("EmailJS", detail);
      }
    } finally {
      setSendingAlert(false);
    }
  }

  async function handleShareStoryByEmail(item: NewsItem) {
    if (sendingStoryId) {
      return;
    }

    setSendingStoryId(item.id);
    try {
      const result = await sendEmailNotification(
        `Story Share: ${item.title}`,
        [
          `Title: ${item.title}`,
          `Source: ${item.source}`,
          `Category: ${TOPIC_LABELS[item.category]}`,
          `Published: ${formatAge(item.minutesAgo)}`,
          ...(item.url ? [`Link: ${item.url}`] : []),
          "",
          "Summary:",
          item.summary,
        ].join("\n")
      );

      if (result.ok) {
        notify("Shared", "Story sent to your EmailJS recipient.");
      } else {
        const normalized = (result.error || "").toLowerCase();
        const blockedForRuntime =
          normalized.includes("non-browser") ||
          normalized.includes("non browser") ||
          normalized.includes("browser applications");
        const detail =
          blockedForRuntime
            ? "Enable non-browser API access in EmailJS dashboard: Account > Security > Allow API for non-browser applications."
            : result.error ||
              "Email send failed. Verify your EmailJS service, template, and public key values.";
        notify("Share Failed", detail);
      }
    } finally {
      setSendingStoryId(null);
    }
  }

  function handlePlaidConnect() {
    setConnectedToPlaid(true);
    notify(
      "Plaid Connected (Mock)",
      "Bank connection simulated. Replace placeholder Plaid keys and Link flow with your real implementation."
    );
  }

  async function handleFoodSearch() {
    const query = foodQuery.trim();
    if (!usdaKey || !query || foodSearching) {
      return;
    }
    const seq = ++foodSearchSeq.current;
    setFoodSearching(true);
    setFoodError(null);
    try {
      const results = await searchFoods(query, usdaKey);
      if (seq === foodSearchSeq.current) setFoodResults(results);
    } catch (error) {
      if (seq === foodSearchSeq.current) {
        setFoodResults(null);
        setFoodError(error instanceof Error ? error.message : "Food search failed.");
      }
    } finally {
      if (seq === foodSearchSeq.current) setFoodSearching(false);
    }
  }

  function pickFood(match: FoodMatch) {
    setFoodName(match.brand ? `${match.name} (${match.brand})` : match.name);
    setFoodCalories(String(match.serving ? match.serving.kcal : match.kcalPer100g));
    setFoodResults(null);
  }

  function addFoodLog() {
    const parsedCalories = Number(foodCalories);
    if (!foodName.trim() || !Number.isFinite(parsedCalories) || parsedCalories <= 0 || parsedCalories > 10000) {
      notify("Invalid Entry", "Enter a food name and a calorie value between 1 and 10000.");
      return;
    }

    foodLogSeq += 1;
    const newLog: FoodLog = {
      id: `${Date.now()}-${foodLogSeq}`,
      name: foodName.trim(),
      calories: Math.round(parsedCalories),
      meal: foodMeal.trim() || "Meal",
    };

    setFoodLogs((current) => [newLog, ...current]);
    setFoodName("");
    setFoodCalories("");
    setFoodMeal("Dinner");
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.bgGrid} />
      <View style={styles.bgOrbTop} />
      <View style={styles.bgOrbMid} />
      <View style={styles.bgOrbBottom} />
      <View style={styles.container}>
        <Text style={styles.header}>All-in-One</Text>
        <Text style={styles.subHeader}>Liquid-glass command center for News, Money, and Health</Text>

        <View style={styles.tabRow}>
          {(["news", "finance", "calories", "settings"] as TabKey[]).map((tab) => (
            <Pressable
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {tab.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        {activeTab === "news" ? (
          <SectionList
            sections={newsSections}
            keyExtractor={(item) => item.id}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.newsListContent}
            ListHeaderComponent={
              <Animated.View
                style={[
                  styles.newsListHeader,
                  {
                    opacity: heroAnim,
                    transform: [
                      {
                        translateY: heroAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [16, 0],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <View style={styles.heroCard}>
                  <Text style={styles.heroKicker}>NEURAL FEED</Text>
                  <Text style={styles.heroTitle}>Futuristic News Stream</Text>
                  <Text style={styles.heroBody}>
                    Choose topics, tune story volume, and tap the mail icon on any story to send that article via EmailJS.
                  </Text>
                  <Text style={styles.liveStatus}>
                    {!guardianKey
                      ? "Demo stories · add a Guardian key in Settings → Keys for live news"
                      : liveLoading
                        ? "Loading live headlines from The Guardian..."
                        : liveError
                          ? `Live news problem: ${liveError} Showing demo stories where needed.`
                          : "Live headlines from The Guardian · tap a title to open it"}
                  </Text>
                  <View style={styles.heroStatRow}>
                    <View style={styles.heroStatBox}>
                      <Text style={styles.heroStatValue}>{preferredCategories.length}</Text>
                      <Text style={styles.heroStatLabel}>Active Topics</Text>
                    </View>
                    <View style={styles.heroStatBox}>
                      <Text style={styles.heroStatValue}>{filteredNews.length}</Text>
                      <Text style={styles.heroStatLabel}>Stories Loaded</Text>
                    </View>
                    <View style={styles.heroStatBox}>
                      <Text style={styles.heroStatValue}>{majorNews.length}</Text>
                      <Text style={styles.heroStatLabel}>Major Alerts</Text>
                    </View>
                  </View>
                </View>

                <SectionCard title="Topic Matrix">
                  <TextInput
                    style={styles.searchInput}
                    value={newsQuery}
                    onChangeText={setNewsQuery}
                    placeholder="Search titles, sources, keywords"
                    placeholderTextColor="#7f9ec2"
                  />
                  <View style={styles.filterToggleRow}>
                    <Text style={styles.bodyText}>Only Major News</Text>
                    <Switch value={onlyMajor} onValueChange={setOnlyMajor} />
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topicScrollRow}>
                    {TOPICS.map((category) => (
                      <Pressable
                        key={category}
                        style={[
                          styles.topicChip,
                          preferredCategories.includes(category) && styles.topicChipActive,
                        ]}
                        onPress={() => toggleCategory(category)}
                      >
                        <Text
                          style={[
                            styles.topicChipText,
                            preferredCategories.includes(category) && styles.topicChipTextActive,
                          ]}
                        >
                          {TOPIC_LABELS[category]}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <Text style={styles.sectionSubTitle}>Stories per selected topic</Text>
                  <View style={styles.countPillRow}>
                    {[5, 8, 10].map((count) => (
                      <Pressable
                        key={count}
                        style={[styles.countPill, storiesPerTopic === count && styles.countPillActive]}
                        onPress={() => setStoriesPerTopic(count as 5 | 8 | 10)}
                      >
                        <Text style={[styles.countPillText, storiesPerTopic === count && styles.countPillTextActive]}>
                          {count}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Pressable
                    style={[styles.primaryButton, sendingAlert && styles.shareButtonDisabled]}
                    onPress={handleMajorNewsAlert}
                    disabled={sendingAlert}
                  >
                    <Text style={styles.primaryButtonText}>
                      {sendingAlert ? "Sending..." : "Send Major News Alert"}
                    </Text>
                  </Pressable>
                </SectionCard>
              </Animated.View>
            }
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeaderWrap}>
                <Text style={styles.sectionHeaderText}>{section.title}</Text>
              </View>
            )}
            renderItem={({ item }) => (
              <Animated.View
                style={{
                  opacity: listAnim,
                  transform: [
                    {
                      translateY: listAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, 0],
                      }),
                    },
                  ],
                }}
              >
                <View style={[styles.newsItem, screenWidth > 420 && styles.newsItemWide]}>
                  <View style={styles.newsTopRow}>
                    <Text style={styles.newsMeta}>{item.source}</Text>
                    <View style={styles.newsTopRight}>
                      <Text style={styles.newsMeta}>{formatAge(item.minutesAgo)}</Text>
                      <Pressable
                        style={[
                          styles.shareButton,
                          sendingStoryId && styles.shareButtonDisabled,
                        ]}
                        onPress={() => handleShareStoryByEmail(item)}
                        disabled={Boolean(sendingStoryId)}
                        accessibilityRole="button"
                        accessibilityLabel={`Share article by email: ${item.title}`}
                        accessibilityState={{ disabled: Boolean(sendingStoryId) }}
                        hitSlop={8}
                      >
                        {sendingStoryId === item.id ? (
                          <ActivityIndicator size="small" color="#dff6ff" />
                        ) : (
                          <Text style={styles.newsShareIcon}>✉</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                  <Text
                    style={styles.newsTitle}
                    onPress={item.url ? () => openLink(item.url!) : undefined}
                    accessibilityRole={item.url ? "link" : undefined}
                  >
                    {item.major ? "MAJOR / " : ""}
                    {item.title}
                    {item.url ? " ↗" : ""}
                  </Text>
                  <Text style={styles.newsSummary}>{item.summary}</Text>
                  <View style={styles.newsTagRow}>
                    <Text style={styles.newsTag}>{TOPIC_LABELS[item.category]}</Text>
                    {item.major ? <Text style={styles.newsMajorTag}>Priority</Text> : null}
                  </View>
                </View>
              </Animated.View>
            )}
            ListEmptyComponent={
              <SectionCard title="No Results">
                <Text style={styles.bodyText}>
                  {preferredCategories.length === 0
                    ? "Select at least one topic to load your feed."
                    : "No stories match your current search and filters."}
                </Text>
              </SectionCard>
            }
          />
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {activeTab === "finance" && (
            <>
              <SectionCard title="Bank Connection (Plaid)">
                <Text style={styles.bodyText}>Status: {connectedToPlaid ? "Connected" : "Not connected"}</Text>
                <Text style={styles.bodyText}>
                  Plaid Client ID: {APP_KEYS.plaid.clientId ? "✓ Set up" : "○ Missing"}
                </Text>
                <Text style={styles.bodyText}>Environment: {APP_KEYS.plaid.plaidEnv}</Text>
                <Text style={styles.smallNote}>
                  Use clientId + secret on backend. Link token should be generated server-side and sent to app.
                </Text>
                <Pressable style={styles.primaryButton} onPress={handlePlaidConnect}>
                  <Text style={styles.primaryButtonText}>Connect Bank</Text>
                </Pressable>
              </SectionCard>

              <SectionCard title="Daily Spending Graph">
                <View style={styles.graphRow}>
                  {DAILY_EXPENSES.map((point) => (
                    <View key={point.day} style={styles.barWrap}>
                      <View
                        style={[
                          styles.bar,
                          { height: Math.max(16, Math.round((point.amount / maxExpense) * 110)) },
                        ]}
                      />
                      <Text style={styles.barLabel}>{point.day}</Text>
                    </View>
                  ))}
                </View>
                <Text style={styles.bodyText}>Weekly total spend: ${weeklyTotal.toFixed(2)}</Text>
              </SectionCard>

              <SectionCard title="Subscription Costs">
                {SUBSCRIPTIONS.map((sub) => (
                  <View key={sub.name} style={styles.rowBetween}>
                    <Text style={styles.bodyText}>{sub.name}</Text>
                    <Text style={styles.bodyText}>${sub.amount.toFixed(2)}</Text>
                  </View>
                ))}
                <View style={styles.rowBetween}>
                  <Text style={styles.totalText}>Monthly total</Text>
                  <Text style={styles.totalText}>${monthlySubscriptionTotal.toFixed(2)}</Text>
                </View>
              </SectionCard>
            </>
          )}

          {activeTab === "calories" && (
            <>
              {usdaKey ? (
                <SectionCard title="Food Search (USDA)">
                  <TextInput
                    style={styles.input}
                    placeholder="Search a food, e.g. banana"
                    placeholderTextColor="#7f8b99"
                    value={foodQuery}
                    onChangeText={setFoodQuery}
                    onSubmitEditing={handleFoodSearch}
                    returnKeyType="search"
                  />
                  <Pressable
                    style={[styles.primaryButton, foodSearching && styles.shareButtonDisabled]}
                    onPress={handleFoodSearch}
                    disabled={foodSearching}
                  >
                    <Text style={styles.primaryButtonText}>{foodSearching ? "Searching..." : "Search"}</Text>
                  </Pressable>
                  {foodError ? <Text style={styles.errorText}>{foodError}</Text> : null}
                  {foodResults && foodResults.length === 0 ? (
                    <Text style={styles.smallNote}>No foods with calorie data found.</Text>
                  ) : null}
                  {foodResults?.map((match) => (
                    <Pressable
                      key={match.id}
                      style={styles.foodResult}
                      onPress={() => pickFood(match)}
                      accessibilityRole="button"
                      accessibilityLabel={`Use ${match.name}`}
                    >
                      <Text style={styles.bodyText}>
                        {match.name}
                        {match.brand ? ` · ${match.brand}` : ""}
                      </Text>
                      <Text style={styles.smallNote}>
                        {match.serving
                          ? `${match.serving.kcal} kcal per serving (${match.serving.label || `${match.serving.size} ${match.serving.unit}`}) · `
                          : ""}
                        {match.kcalPer100g} kcal / 100 g
                      </Text>
                    </Pressable>
                  ))}
                  {foodResults ? (
                    <Text style={styles.smallNote}>Tap a food to fill the form below. Data: USDA FoodData Central.</Text>
                  ) : null}
                </SectionCard>
              ) : null}

              <SectionCard title="Daily Calorie Trackers">
                <TextInput
                  style={styles.input}
                  placeholder="Food name"
                  placeholderTextColor="#7f8b99"
                  value={foodName}
                  onChangeText={setFoodName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Calories"
                  placeholderTextColor="#7f8b99"
                  keyboardType="numeric"
                  value={foodCalories}
                  onChangeText={setFoodCalories}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Meal type (Breakfast, Lunch, Dinner...)"
                  placeholderTextColor="#7f8b99"
                  value={foodMeal}
                  onChangeText={setFoodMeal}
                />
                <Pressable style={styles.primaryButton} onPress={addFoodLog}>
                  <Text style={styles.primaryButtonText}>Add Food</Text>
                </Pressable>
                <Text style={styles.totalText}>Total calories today: {totalCalories}</Text>
              </SectionCard>

              <SectionCard title="Food Log">
                {foodLogs.map((log) => (
                  <View key={log.id} style={styles.rowBetween}>
                    <Text style={styles.bodyText}>
                      {log.meal}: {log.name}
                    </Text>
                    <Text style={styles.bodyText}>{log.calories} kcal</Text>
                  </View>
                ))}
              </SectionCard>
            </>
          )}

          {activeTab === "settings" && (
            <>
            <SectionCard title="Notifications & EmailJS">
              <View style={styles.rowBetween}>
                <Text style={styles.bodyText}>Enable EmailJS Alerts</Text>
                <Switch value={emailAlertsEnabled} onValueChange={setEmailAlertsEnabled} />
              </View>
              <Text style={styles.smallNote}>
                {isEmailJsConfigured
                  ? "EmailJS keys are loaded from EXPO_PUBLIC_EMAILJS_* env vars."
                  : "EmailJS is not configured. Add the EXPO_PUBLIC_EMAILJS_* values from .env.example to .env.local and restart Expo."}
              </Text>
            </SectionCard>

            <SectionCard title="🗝️ Keys">
              <Text style={styles.smallNote}>
                Values are never shown here. Add them to .env.local (see .env.example), then restart Expo.
              </Text>
              {KEY_LIST.map((key) => (
                <View key={key.name} style={styles.keyRow}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.keyName}>{key.name}</Text>
                    <Text style={key.isSet ? styles.keySet : styles.keyMissing}>
                      {key.isSet ? "✓ Set up" : "○ Missing"}
                    </Text>
                  </View>
                  <Text style={styles.bodyText}>{key.purpose}</Text>
                  {key.envNames.map((envName) => (
                    <Text key={envName} style={styles.keyEnv}>
                      {envName}
                    </Text>
                  ))}
                  <Pressable
                    style={styles.keyLink}
                    onPress={() => openLink(key.getKeyUrl)}
                    accessibilityRole="link"
                    accessibilityLabel={`Get key for ${key.name}`}
                  >
                    <Text style={styles.keyLinkText}>Get key ↗</Text>
                  </Pressable>
                </View>
              ))}
            </SectionCard>
            </>
            )}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#050b16",
    // The decorative orbs sit partly off-screen; without clipping they widen the page on web.
    overflow: "hidden",
  },
  bgGrid: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(115, 167, 255, 0.02)",
  },
  bgOrbTop: {
    position: "absolute",
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: "#3ec5ff",
    opacity: 0.2,
    top: -130,
    right: -80,
  },
  bgOrbMid: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "#2fa7ff",
    opacity: 0.12,
    top: 190,
    left: -120,
  },
  bgOrbBottom: {
    position: "absolute",
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: "#55ffc2",
    opacity: 0.14,
    bottom: -140,
    right: -100,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  header: {
    color: "#f7fcff",
    fontSize: 31,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  subHeader: {
    color: "#b9d0eb",
    marginTop: 4,
    marginBottom: 14,
    letterSpacing: 0.2,
  },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: "rgba(20, 35, 64, 0.58)",
    borderWidth: 1,
    borderColor: "rgba(170, 208, 255, 0.35)",
  },
  tabActive: {
    backgroundColor: "rgba(112, 228, 255, 0.36)",
    borderColor: "rgba(213, 243, 255, 0.8)",
  },
  tabText: {
    color: "#d7e6f8",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  tabTextActive: {
    color: "#ecfbff",
  },
  scrollContent: {
    paddingBottom: 28,
    gap: 12,
  },
  newsListContent: {
    paddingBottom: 28,
  },
  newsListHeader: {
    gap: 12,
    paddingBottom: 8,
  },
  card: {
    backgroundColor: "rgba(13, 26, 52, 0.54)",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(173, 210, 255, 0.35)",
    shadowColor: "#66d9ff",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  cardTitle: {
    color: "#f0f9ff",
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 10,
  },
  sectionSubTitle: {
    color: "#90aacb",
    marginBottom: 8,
    marginTop: 10,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sectionHeaderWrap: {
    marginBottom: 6,
    marginTop: 4,
  },
  sectionHeaderText: {
    color: "#eef8ff",
    fontWeight: "800",
    fontSize: 17,
    letterSpacing: 0.3,
  },
  heroCard: {
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(167, 219, 255, 0.45)",
    backgroundColor: "rgba(20, 56, 84, 0.48)",
    shadowColor: "#74d7ff",
    shadowOpacity: 0.26,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  heroKicker: {
    color: "#9cecff",
    fontWeight: "800",
    letterSpacing: 1.5,
    fontSize: 12,
    marginBottom: 6,
  },
  heroTitle: {
    color: "#f2fbff",
    fontSize: 26,
    fontWeight: "800",
    marginBottom: 8,
    letterSpacing: 0.4,
  },
  heroBody: {
    color: "#c7def4",
    lineHeight: 21,
    marginBottom: 14,
  },
  heroStatRow: {
    flexDirection: "row",
    gap: 8,
  },
  heroStatBox: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(11, 27, 52, 0.52)",
    borderWidth: 1,
    borderColor: "rgba(166, 209, 255, 0.3)",
    alignItems: "center",
  },
  heroStatValue: {
    color: "#bafcff",
    fontWeight: "800",
    fontSize: 18,
  },
  heroStatLabel: {
    color: "#afc7dd",
    fontSize: 11,
    marginTop: 2,
  },
  bodyText: {
    color: "#d6e6f5",
    marginBottom: 8,
  },
  smallNote: {
    color: "#9ab2cc",
    marginTop: 8,
    fontSize: 12,
  },
  primaryButton: {
    marginTop: 8,
    backgroundColor: "rgba(120, 235, 255, 0.38)",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(216, 245, 255, 0.72)",
  },
  primaryButtonText: {
    color: "#f3fcff",
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  searchInput: {
    backgroundColor: "rgba(11, 24, 47, 0.6)",
    borderWidth: 1,
    borderColor: "rgba(169, 210, 255, 0.4)",
    color: "#f0f9ff",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  filterToggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  topicScrollRow: {
    flexDirection: "row",
    gap: 8,
    paddingBottom: 4,
  },
  topicChip: {
    borderWidth: 1,
    borderColor: "rgba(162, 207, 255, 0.35)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(13, 32, 58, 0.52)",
  },
  topicChipActive: {
    backgroundColor: "rgba(111, 227, 255, 0.4)",
    borderColor: "rgba(216, 246, 255, 0.8)",
  },
  topicChipText: {
    color: "#deebf9",
    fontWeight: "700",
  },
  topicChipTextActive: {
    color: "#f4fdff",
  },
  countPillRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 4,
  },
  countPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(170, 211, 255, 0.35)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(10, 24, 44, 0.45)",
  },
  countPillActive: {
    backgroundColor: "rgba(116, 233, 255, 0.42)",
    borderColor: "rgba(218, 245, 255, 0.8)",
  },
  countPillText: {
    color: "#d3e3f3",
    fontWeight: "700",
  },
  countPillTextActive: {
    color: "#f3fdff",
  },
  newsItem: {
    backgroundColor: "rgba(14, 31, 57, 0.55)",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(169, 209, 255, 0.34)",
    marginBottom: 8,
    shadowColor: "#68d7ff",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  newsItemWide: {
    padding: 14,
  },
  newsTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  newsTopRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  newsTitle: {
    color: "#f2fbff",
    fontWeight: "700",
    marginBottom: 6,
    lineHeight: 21,
    fontSize: 15,
  },
  newsSummary: {
    color: "#cfe1f3",
    marginBottom: 8,
    lineHeight: 19,
  },
  newsMeta: {
    color: "#bbd0e6",
    fontSize: 12,
  },
  shareButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(121, 232, 255, 0.33)",
    borderWidth: 1,
    borderColor: "rgba(219, 244, 255, 0.76)",
  },
  shareButtonDisabled: {
    opacity: 0.7,
  },
  newsShareIcon: {
    color: "#f3fcff",
    fontSize: 16,
    fontWeight: "800",
  },
  newsTagRow: {
    flexDirection: "row",
    gap: 8,
  },
  newsTag: {
    color: "#d4efff",
    borderWidth: 1,
    borderColor: "rgba(163, 206, 247, 0.52)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: "rgba(9, 27, 48, 0.45)",
  },
  newsMajorTag: {
    color: "#dfffea",
    borderWidth: 1,
    borderColor: "rgba(125, 238, 194, 0.65)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: "rgba(15, 54, 39, 0.45)",
  },
  graphRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 10,
    marginTop: 8,
  },
  barWrap: {
    alignItems: "center",
    width: 32,
  },
  bar: {
    width: 20,
    borderRadius: 8,
    backgroundColor: "rgba(137, 243, 255, 0.8)",
  },
  barLabel: {
    color: "#c8d9eb",
    marginTop: 6,
    fontSize: 11,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    gap: 10,
  },
  totalText: {
    color: "#f3fcff",
    fontWeight: "800",
    marginTop: 8,
  },
  liveStatus: {
    color: "#9cecff",
    fontSize: 12,
    marginBottom: 12,
  },
  errorText: {
    color: "#ffb4a8",
    marginTop: 8,
  },
  foodResult: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(165, 206, 245, 0.3)",
    backgroundColor: "rgba(11, 25, 45, 0.45)",
  },
  keyRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(173, 210, 255, 0.2)",
  },
  keyName: {
    color: "#f0f9ff",
    fontWeight: "800",
    flexShrink: 1,
  },
  keySet: {
    color: "#7dffc4",
    fontWeight: "800",
  },
  keyMissing: {
    color: "#ffd27d",
    fontWeight: "800",
  },
  keyEnv: {
    color: "#b9d0eb",
    fontSize: 12,
    fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
    marginBottom: 2,
  },
  keyLink: {
    alignSelf: "flex-start",
    marginTop: 8,
    minHeight: 44,
    justifyContent: "center",
  },
  keyLinkText: {
    color: "#9cecff",
    fontWeight: "800",
  },
  input: {
    backgroundColor: "rgba(11, 25, 45, 0.62)",
    borderWidth: 1,
    borderColor: "rgba(165, 206, 245, 0.4)",
    color: "#f0f8ff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 8,
  },
});
