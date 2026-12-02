# Astro blog, written in Lydie

A small blog for [Astro](https://astro.build) with [Lydie](https://lydie.co) as its CMS. You write in Lydie, and the site copies your posts and their pictures when it's built.

![The blog's front page: a headline, a wide photo of a wooden boat in a shed, and the latest post](.github/screenshot.jpg)

- Pictures you drop into a page are downloaded, resized for each screen and served from your own domain. Visitors never load anything from Lydie.
- Drafts show while you work on the site and never in a build.
- Light and dark, an RSS feed, a sitemap and link previews. No JavaScript in the browser.
- One stylesheet, no CSS framework, about ten files to read.

[Write in Lydie, publish with Astro](https://lydie.co/blog/astro-blog-with-lydie) goes through it step by step.

## Start

```bash
pnpm create astro@latest --template lydiehq/astro-blog
cd <your folder>
pnpm dev
```

It runs with sample posts until you connect a collection. You need Node 22.23.4 or newer.

## Connect Lydie

1. In a Lydie Cloud workspace, make a collection called **Posts** with these properties:

   | Property    | Type             |                                                 |
   | ----------- | ---------------- | ----------------------------------------------- |
   | Status      | Select or Status | Needs the options `Draft` and `Published`       |
   | Date        | Date             | Optional. The day the page was made, when empty |
   | Description | Text             | Optional. Under the title, and in link previews |
   | Cover       | Files            | Optional. The first picture is used             |
   | Slug        | Text             | Optional. Made from the title, when empty       |

2. In **Settings → Agents & API → Hosted API**, make an API token that can only read.
3. Copy `.env.example` to `.env` and fill it in. The collection is its address, copied from the browser.

Start the site again and your posts are there. Once they are, you can delete `src/content/posts`.

> The token can read everything you can in that workspace, so keep it out of git and the browser. It's only used during the build. If the workspace holds more than the blog, consider giving the blog its own.

## Publish

The site is static, so it goes anywhere Astro does. Set `LYDIE_TOKEN` and `LYDIE_COLLECTION` where you build it, and `url` in `src/site.ts`.

A new post needs a new build. Your host's deploy hook can be called from Lydie:

1. Make a deploy hook at your host ([Cloudflare](https://developers.cloudflare.com/workers/ci-cd/builds/deploy-hooks/), [Netlify](https://docs.netlify.com/build/configure-builds/build-hooks/), [Vercel](https://vercel.com/docs/deploy-hooks)).
2. In Lydie, **Settings → Publishing → Webhook → Connect**, and paste its address.
3. Open the collection, press <kbd>⌘K</kbd> (<kbd>Ctrl K</kbd>), choose **Publish this document**, then **Publish to…**. Untick `markdown` and `html` (the host needs the call, not your text), and turn on **Include subpages**.

From then on, **Publish now** on the collection builds the site with what has changed. The hook is called once for each changed page, so the first time it's called for all of them.

If Lydie can't be reached, or the token was revoked, the build fails and the site you have stays up.

## What works in a post

Headings, lists, tables, code, quotes, footnotes, highlights, callouts, toggles and columns.

- **Pictures:** PNG, JPEG, GIF, WebP and AVIF. The file's name is the description (`red-boat.jpg` becomes "red boat"), unless you write one: `![[red-boat.jpg|Alma, before the repair]]`. HEIC photos are left out with a warning.
- **Captions:** a line in italics right under a picture.
- **Video, audio and other files** are copied to the site as they are.
- **Links to other posts** become links on the site. A link to a page that isn't published becomes plain text.
- **`%%comments%%`** are left out.

Embedded posts become links. Embedded collections and math are not supported.

## Make it yours

| File                    |                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `src/site.ts`           | Name, description, address, language                                                       |
| `src/styles/global.css` | Colours, font and widths are at the top                                                    |
| `src/content.config.ts` | Which rows are posts, and which properties the site can use                                |
| `src/lydie/`            | The loader. It depends on nothing else here, so you can copy it to a site you already have |

`pnpm test` checks the loader, `pnpm check` the types.

## Licence

[MIT](LICENSE). The sample photos were generated with AI, and the boats are made up.
