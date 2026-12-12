import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  functions: {
    api: {
      name: "Haitham IGCSE Portal API",
      source: "neon/api.ts",
      env: {
        NODE_ENV: "production",
        APP_URL: "https://mr-haithamhussein.com",
        RESEND_FROM_EMAIL: "Mr. Haitham Hussien <noreply@mr-haithamhussein.com>",
        RESEND_REPLY_TO: "Ahmed.amin22@yahoo.com",
        EDUCATOR_NOTIFICATION_EMAIL: "Ahmed.amin22@yahoo.com",
        GEMINI_API_KEY: { value: process.env.GEMINI_API_KEY, required: true },
        RESEND_API_KEY: { value: process.env.RESEND_API_KEY, required: "default-branch" },
        EDUCATOR_JWT_SECRET: { value: process.env.EDUCATOR_JWT_SECRET, required: "default-branch" },
      },
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
