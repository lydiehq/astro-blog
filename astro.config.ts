import sitemap from "@astrojs/sitemap";
import { defineConfig, envField } from "astro/config";

import { SITE } from "./src/site.ts";

export default defineConfig({
  site: SITE.url,
  integrations: [sitemap()],
  // Every image, also those in posts, gets a size for each screen.
  image: { layout: "constrained", responsiveStyles: true },
  markdown: {
    shikiConfig: { themes: { light: "github-light", dark: "github-dark" } },
  },
  env: {
    schema: {
      LYDIE_TOKEN: envField.string({ context: "server", access: "secret", optional: true }),
      LYDIE_COLLECTION: envField.string({ context: "server", access: "secret", optional: true }),
      LYDIE_API_URL: envField.string({
        context: "server",
        access: "secret",
        default: "https://api.lydie.co",
      }),
    },
  },
});
