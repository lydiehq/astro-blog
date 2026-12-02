import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";
import { LYDIE_API_URL, LYDIE_COLLECTION, LYDIE_TOKEN } from "astro:env/server";

import { lydieLoader } from "./lydie/loader.ts";

if (Boolean(LYDIE_TOKEN) !== Boolean(LYDIE_COLLECTION)) {
  throw new Error("Set both LYDIE_TOKEN and LYDIE_COLLECTION, or neither to see the sample posts");
}

const posts = defineCollection({
  loader:
    LYDIE_TOKEN && LYDIE_COLLECTION
      ? lydieLoader({
          token: LYDIE_TOKEN,
          collection: LYDIE_COLLECTION,
          apiUrl: LYDIE_API_URL,
          // Drafts show while you work on the site, and never in a build.
          filter: ({ status }) =>
            status === "Published" || (import.meta.env.DEV && status === "Draft"),
          href: (slug) => `/posts/${slug}/`,
        })
      : glob({ pattern: "**/*.md", base: "./src/content/posts" }),
  // To use another property of your collection, add it here by its name in lower case.
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string().optional(),
      date: z.coerce.date(),
      cover: image().optional(),
      status: z.string().optional(),
    }),
});

export const collections = { posts };
