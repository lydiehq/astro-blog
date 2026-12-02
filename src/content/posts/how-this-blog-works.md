---
title: How this blog works
description: The posts are pages in Lydie. This site copies them when it’s built.
date: 2026-10-30
---

I write in [Lydie](https://lydie.co). Every post is a page in a collection called Posts, with a status, a date and a cover. When I set the status to Published, the site is built again and the post is on it.

The part that does the work is a loader, and this is how it is set up:

```ts title="src/content.config.ts"
lydieLoader({
  token: LYDIE_TOKEN,
  collection: LYDIE_COLLECTION,
  filter: ({ status }) => status === "Published",
  href: (slug) => `/posts/${slug}/`,
});
```

Pictures I drop into a page are downloaded with it, resized for each screen and served from here. If Lydie is down, this page isn't.

You're reading a sample post, by the way. It's a Markdown file in `src/content/posts`, and it disappears as soon as you connect a collection of your own.
