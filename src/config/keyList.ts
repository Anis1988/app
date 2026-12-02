import { APP_KEYS, isEmailJsConfigured } from "./keys";

// What the Settings → Keys list shows. Only booleans are exposed, never values.
export type KeyInfo = {
  name: string;
  purpose: string;
  envNames: string[];
  isSet: boolean;
  getKeyUrl: string;
};

export const KEY_LIST: KeyInfo[] = [
  {
    name: "EmailJS",
    purpose: "Emails a story or the major news alert to you.",
    envNames: [
      "EXPO_PUBLIC_EMAILJS_SERVICE_ID",
      "EXPO_PUBLIC_EMAILJS_TEMPLATE_ID",
      "EXPO_PUBLIC_EMAILJS_PUBLIC_KEY",
      "EXPO_PUBLIC_EMAILJS_TO_EMAIL (optional)",
    ],
    isSet: isEmailJsConfigured,
    getKeyUrl: "https://dashboard.emailjs.com/admin",
  },
  {
    name: "The Guardian",
    purpose: "Live headlines in the News tab (else demo stories).",
    envNames: ["EXPO_PUBLIC_GUARDIAN_API_KEY"],
    isSet: Boolean(APP_KEYS.news.guardianApiKey),
    getKeyUrl: "https://open-platform.theguardian.com/access/",
  },
  {
    name: "USDA FoodData Central",
    purpose: "Food search with calories in the Calories tab.",
    envNames: ["EXPO_PUBLIC_USDA_FDC_API_KEY"],
    isSet: Boolean(APP_KEYS.food.usdaApiKey),
    getKeyUrl: "https://fdc.nal.usda.gov/api-key-signup",
  },
  {
    name: "Plaid",
    purpose: "Bank connection (shown only; the Plaid secret must live on a server).",
    envNames: ["EXPO_PUBLIC_PLAID_CLIENT_ID", "EXPO_PUBLIC_PLAID_ENV (optional)"],
    isSet: Boolean(APP_KEYS.plaid.clientId),
    getKeyUrl: "https://dashboard.plaid.com/developers/keys",
  },
];
