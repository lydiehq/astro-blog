import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import type { Loader } from "astro/loaders";

import { type Attachment, createApi, type Row } from "./api.ts";
import { type File, slugify, toSiteMarkdown } from "./markdown.ts";

type Options = {
  /** An API token with read access, from Settings → Agents & API in Lydie. */
  token: string;
  /** The collection's address in Lydie, or its id. */
  collection: string;
  /** Which rows are posts. Property names are in lower case. */
  filter(properties: Record<string, unknown>): boolean;
  /** Where a post lives on this site, for links between posts. */
  href(slug: string): string;
  apiUrl?: string;
};

// Images go where Astro's image pipeline can read them, other files where they are served as they
// are. Both folders are made by the loader and are not in git.
const IMAGES = ".lydie/";
const FILES = "public/lydie/";

const IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

/** Loads the pages of a Lydie collection as an Astro content collection, images included. */
export function lydieLoader(options: Options): Loader {
  return {
    name: "lydie",
    async load({ store, logger, config, parseData, renderMarkdown }) {
      const collectionId = parseId(options.collection);
      const api = createApi({
        token: options.token,
        url: (options.apiUrl ?? "https://api.lydie.co").replace(/\/$/, ""),
      });

      const [rows, attachments] = await Promise.all([
        api.rows(collectionId),
        api.attachments(collectionId),
      ]);
      const posts = rows
        .map((row) => ({ row, properties: lowerCaseKeys(row.properties) }))
        .filter(({ properties }) => options.filter(properties))
        .map(({ row, properties }) => ({ row, properties, slug: slugOf(row, properties) }));
      assertUniqueSlugs(posts);
      if (posts.length === 0) {
        logger.warn(`None of the collection's ${rows.length} pages is published yet`);
      }

      const urls = new Map(posts.map((p) => [p.row.title.toLowerCase(), options.href(p.slug)]));
      for (const post of posts) urls.set(post.row.id, options.href(post.slug));

      // A token can read the whole workspace. Only files of published posts, and files that belong
      // to no page (an image uploaded to a property), may end up on the site.
      const published = new Set(posts.map((p) => p.row.id));
      const usable = attachments.filter((a) => !a.documentId || published.has(a.documentId));

      const root = new URL(config.root);
      await mkdir(new URL(IMAGES, root), { recursive: true });
      const downloads = new Map<string, Promise<void>>();
      const inUse = new Set<string>();

      /** Where a file will be on this site. The download is started on the way. */
      function place(attachment: Attachment): File | null {
        const type = attachment.contentType;
        const image = IMAGE_TYPES[type];
        if (!image && type.startsWith("image/")) return null;
        // Named by content, so a changed image is a new file and an unchanged one is kept.
        const extension = image ?? extname(attachment.filename).toLowerCase();
        const name = attachment.sha256.slice(0, 20) + extension;
        const path = (image ? IMAGES : FILES) + name;
        inUse.add(path);
        if (!downloads.has(path)) downloads.set(path, download(attachment, new URL(path, root)));
        return {
          kind: image ? "image" : mediaKind(type),
          url: image ? `./${name}` : `${config.base.replace(/\/$/, "")}/lydie/${name}`,
          name: attachment.filename,
        };
      }

      async function download(attachment: Attachment, to: URL): Promise<void> {
        if (existsSync(to)) return;
        await mkdir(new URL(".", to), { recursive: true });
        await writeFile(to, await api.download(attachment.id));
      }

      const entries = await mapLimit(posts, 6, async ({ row, properties, slug }) => {
        const file = (reference: string): File | null => {
          const attachment = findAttachment(reference, usable, row.id);
          const placed = attachment && place(attachment);
          if (!placed && looksLikeFile(reference)) {
            logger.warn(
              attachment
                ? `"${row.title}": ${attachment.filename} is ${attachment.contentType}, which most browsers can't show. Use a JPEG or PNG.`
                : /^https?:/.test(reference)
                  ? `"${row.title}": the cover is a link to ${reference}. Upload the picture to use it.`
                  : `"${row.title}": no file called ${reference}`,
            );
          }
          return placed;
        };
        const body = toSiteMarkdown(await api.markdown(row.id), {
          file,
          post: (title) => urls.get(title.toLowerCase()) ?? urls.get(lastSegment(title)) ?? null,
        });
        const cover = coversOf(row.properties)
          .map(file)
          .find((f) => f?.kind === "image");
        return {
          id: slug,
          body,
          data: {
            ...properties,
            title: row.title,
            date: dateOf(properties.date) ?? row.createdAt,
            cover: cover?.url,
          },
        };
      });
      await Promise.all(downloads.values());

      // Everything is here, so a failure above leaves the last good content alone and stops a build.
      store.clear();
      for (const { id, body, data } of entries) {
        // There is no such file: it is what image paths are relative to.
        const filePath = `${IMAGES}${id}.md`;
        const fileURL = new URL(filePath, root);
        const rendered = await renderMarkdown(body, { fileURL });
        store.set({
          id,
          body,
          filePath,
          rendered,
          assetImports: rendered.metadata?.imagePaths as string[] | undefined,
          data: await parseData({ id, data, filePath: fileURLToPath(fileURL) }),
        });
      }
      await removeUnused(root, inUse);
      logger.info(`Loaded ${entries.length} posts and ${inUse.size} files from Lydie`);
    },
  };
}

/** The id at the end of a page's address, or the id itself. */
export function parseId(collection: string): string {
  const hex =
    /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?=$|[/?#])/i;
  const match = hex.exec(collection.trim());
  if (!match) {
    throw new Error(
      `LYDIE_COLLECTION should be the address of your collection in Lydie, not "${collection}"`,
    );
  }
  return match.slice(1).join("-").toLowerCase();
}

/** The file a page means: by id, or by name among its own files before the workspace's. */
export function findAttachment(
  reference: string,
  attachments: Attachment[],
  documentId: string,
): Attachment | null {
  const id = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.exec(reference)?.[0].toLowerCase();
  const byId = id && attachments.find((a) => a.id === id);
  if (byId) return byId;
  const name = lastSegment(reference);
  const named = attachments.filter((a) => a.filename.toLowerCase() === name);
  return (
    named.find((a) => a.documentId === documentId) ??
    named.find((a) => a.documentId === null) ??
    named[0] ??
    null
  );
}

function slugOf(row: Row, properties: Record<string, unknown>): string {
  const own = typeof properties.slug === "string" ? slugify(properties.slug) : "";
  return own || slugify(row.title) || row.id;
}

function assertUniqueSlugs(posts: { row: Row; slug: string }[]): void {
  const seen = new Map<string, string>();
  for (const { row, slug } of posts) {
    const other = seen.get(slug);
    if (other !== undefined) {
      throw new Error(`"${other}" and "${row.title}" have the same address (${slug})`);
    }
    seen.set(slug, row.title);
  }
}

// A date property is "2026-12-01", with a time after it or a second date for a range.
const dateOf = (value: unknown): string | undefined =>
  typeof value === "string" ? /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] : undefined;

/**
 * What may be the post's picture: a Files property called Cover, or what "Add cover" on the page
 * sets, which is kept under the same name and can also be a colour or a gradient.
 */
export const coversOf = (properties: Record<string, unknown>): string[] =>
  Object.entries(properties)
    .filter(([key]) => key.toLowerCase() === "cover")
    .flatMap(([, value]) => value)
    .filter(
      (value) =>
        typeof value === "string" && value !== "" && !/^#|^gradient:|^[a-z]+$/i.test(value),
    )
    .map(String);

const lowerCaseKeys = (record: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]));

const lastSegment = (path: string) => path.split("/").pop()!.toLowerCase();

const looksLikeFile = (reference: string) =>
  /^attachment:|\.(?!md$)[a-z0-9]{2,5}$|^[0-9a-f-]{36}$/i.test(reference);

function mediaKind(contentType: string): File["kind"] {
  if (contentType.startsWith("video/")) return "video";
  if (contentType.startsWith("audio/")) return "audio";
  return "other";
}

async function removeUnused(root: URL, inUse: Set<string>): Promise<void> {
  for (const folder of [IMAGES, FILES]) {
    const names = await readdir(new URL(folder, root)).catch(() => []);
    const unused = names.filter((name) => !inUse.has(folder + name));
    await Promise.all(unused.map((name) => rm(new URL(folder + name, root), { force: true })));
  }
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await run(items[i]!);
      }
    }),
  );
  return results;
}
