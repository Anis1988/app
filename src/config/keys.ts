// All values come from EXPO_PUBLIC_* env vars (see .env.example). Expo inlines
// them into the client bundle at build time, so they are visible to anyone who
// has the app: never put private keys or server secrets here (EmailJS private
// key, Plaid secret, access tokens). Those belong on a backend.
// Each var must be read with static dot notation or Expo will not inline it.

const env = (value: string | undefined): string => (value ?? "").trim();

export const APP_KEYS = {
  app: {
    appName: "All-in-One",
  },
  plaid: {
    plaidEnv: env(process.env.EXPO_PUBLIC_PLAID_ENV) || "sandbox",
    clientId: env(process.env.EXPO_PUBLIC_PLAID_CLIENT_ID),
  },
  emailJs: {
    serviceId: env(process.env.EXPO_PUBLIC_EMAILJS_SERVICE_ID),
    templateId: env(process.env.EXPO_PUBLIC_EMAILJS_TEMPLATE_ID),
    publicKey: env(process.env.EXPO_PUBLIC_EMAILJS_PUBLIC_KEY),
    fromName: env(process.env.EXPO_PUBLIC_EMAILJS_FROM_NAME) || "All-in-One Alerts",
    toEmail: env(process.env.EXPO_PUBLIC_EMAILJS_TO_EMAIL),
  },
  news: {
    // The Guardian Open Platform. Optional: without it the feed uses built-in demo stories.
    guardianApiKey: env(process.env.EXPO_PUBLIC_GUARDIAN_API_KEY),
  },
  food: {
    // USDA FoodData Central (api.data.gov). Optional: enables food search in the Calories tab.
    usdaApiKey: env(process.env.EXPO_PUBLIC_USDA_FDC_API_KEY),
  },
};

export const isEmailJsConfigured = Boolean(
  APP_KEYS.emailJs.serviceId && APP_KEYS.emailJs.templateId && APP_KEYS.emailJs.publicKey
);
