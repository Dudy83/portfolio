import { defineConfig, envField } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";


// Static pages (prerendered HTML, readable without JavaScript) plus on-demand actions
// served by the Node adapter, mounted in the Express server of server/index.ts.
export default defineConfig({
  site: "https://guillaume-zehren.com",
  output: "static",
  trailingSlash: "never",
  build: { format: "file" },
  adapter: node({ mode: "middleware" }),
  integrations: [react(), sitemap({ filter: (page) => !page.includes("/dev/") })],
  server: { host: true, port: 4321 },
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()] },
  // Every variable is a server secret: read from the environment when the server runs, never inlined at build time.
  env: {
    schema: {
      MAILJET_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      MAILJET_API_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
      CONTACT_FROM_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
      CONTACT_TO_EMAIL: envField.string({ context: "server", access: "secret", optional: true }),
      MAIL_MODE: envField.enum({
        context: "server",
        access: "secret",
        values: ["live", "dry-run"],
        default: "dry-run",
      }),
      DATA_DIR: envField.string({ context: "server", access: "secret", default: "./data" }),
    },
  },
});
