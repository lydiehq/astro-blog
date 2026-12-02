// Lydie Markdown → Markdown that Astro renders.
//
// Lydie writes CommonMark with GitHub's extensions, which Astro already understands, and some of
// Obsidian's syntax, which it does not. This turns the second kind into the first, or into HTML.

export type File = { kind: "image" | "video" | "audio" | "other"; url: string; name: string };

export type Resolvers = {
  /** The file a reference names ("boat.jpg", "attachment:<id>"), or null when there is none. */
  file(reference: string): File | null;
  /** The address of the post a [[link]] names, or null when it is not on this site. */
  post(title: string): string | null;
};

export function toSiteMarkdown(markdown: string, resolve: Resolvers): string {
  const lines = withoutComments(markdown.replaceAll("\r\n", "\n")).split("\n");
  return blocks(lines, resolve).join("\n").trim() + "\n";
}

// --- Comments ------------------------------------------------------------------------------------

const CODE =
  /^[ \t>]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\1[`~]*[ \t]*$|(?![\s\S]))|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\2(?!`)/gm;

/** `%%a note to yourself%%` must never reach the site. */
function withoutComments(markdown: string): string {
  const code = [...markdown.matchAll(CODE)].map((m) => [m.index, m.index + m[0].length] as const);
  let out = "";
  let at = 0;
  for (;;) {
    const open = markdown.indexOf("%%", at);
    if (open === -1) return out + markdown.slice(at);
    const inside = code.find(([from, to]) => open >= from && open < to);
    if (inside) {
      out += markdown.slice(at, inside[1]);
      at = inside[1];
      continue;
    }
    const close = markdown.indexOf("%%", open + 2);
    if (close === -1) return out + markdown.slice(at);
    out += markdown.slice(at, open);
    at = close + 2;
  }
}

// --- Blocks --------------------------------------------------------------------------------------

const FENCE = /^\s*(`{3,}|~{3,})/;
const CALLOUT = /^>\s?\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/;
const COLUMNS = /^(:{4,})columns\s*$/;
const COLUMN = /^(:{3,})column(?:\{[^}]*\})?\s*$/;
const ONLY_EMBED = /^!\[\[[^\]]+\]\]$|^!\[[^\]]*\]\([^)]+\)$/;
const ONLY_ITALIC = /^([*_])(?![*_\s])([^*_]+)\1$/;

function blocks(lines: string[], resolve: Resolvers): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      const end = lines.findIndex((l, j) => j > i && closes(l, fence));
      const last = end === -1 ? lines.length - 1 : end;
      out.push(...lines.slice(i, last + 1));
      i = last;
      continue;
    }

    const callout = CALLOUT.exec(line);
    if (callout) {
      const body: string[] = [];
      while (i + 1 < lines.length && lines[i + 1]!.startsWith(">")) {
        body.push(lines[++i]!.replace(/^> ?/, ""));
      }
      out.push(...calloutHtml(callout[1]!.toLowerCase(), callout[2]!, callout[3]!, body, resolve));
      continue;
    }

    const columns = COLUMNS.exec(line)?.[1];
    if (columns) {
      const end = lines.findIndex((l, j) => j > i && l.trimEnd() === columns);
      if (end !== -1) {
        out.push(...columnsHtml(lines.slice(i + 1, end), resolve));
        i = end;
        continue;
      }
    }

    // An italic line right under an image is its caption.
    if (ONLY_EMBED.test(line.trim())) {
      const image = inline(line.trim(), resolve);
      const next = lines[i + 1]?.trim() === "" ? i + 2 : i + 1;
      const caption = ONLY_ITALIC.exec(lines[next]?.trim() ?? "")?.[2];
      if (caption && image.startsWith("![") && !lines[next + 1]?.trim()) {
        const text = inline(caption, resolve);
        out.push(
          "<figure>",
          "",
          image,
          "",
          "<figcaption>",
          "",
          text,
          "",
          "</figcaption>",
          "</figure>",
          "",
        );
        i = next;
        continue;
      }
      out.push(image);
      continue;
    }

    out.push(inline(line, resolve));
  }
  return out;
}

const closes = (line: string, fence: string) =>
  line.trim().length >= fence.length && line.trim() === fence[0]!.repeat(line.trim().length);

function calloutHtml(
  kind: string,
  fold: string,
  title: string,
  body: string[],
  resolve: Resolvers,
): string[] {
  // Lydie's toggles: the first line shows, the rest opens under it.
  if (kind === "toggle") {
    const first = title || (body.shift() ?? "").replace(/^#+\s+/, "");
    return [
      fold === "-" ? "<details>" : "<details open>",
      "<summary>",
      "",
      inline(first, resolve),
      "",
      "</summary>",
      "",
      ...blocks(body, resolve),
      "",
      "</details>",
      "",
    ];
  }
  const heading = title || kind[0]!.toUpperCase() + kind.slice(1);
  return [
    `<aside class="callout" data-kind="${kind}">`,
    `<div class="callout-title">`,
    "",
    inline(heading, resolve),
    "",
    "</div>",
    "",
    ...blocks(body, resolve),
    "",
    "</aside>",
    "",
  ];
}

function columnsHtml(lines: string[], resolve: Resolvers): string[] {
  const out = [`<div class="columns">`, ""];
  for (let i = 0; i < lines.length; i++) {
    const fence = COLUMN.exec(lines[i]!)?.[1];
    if (!fence) continue;
    const end = lines.findIndex((l, j) => j > i && l.trimEnd() === fence);
    const last = end === -1 ? lines.length : end;
    out.push("<div>", "", ...blocks(lines.slice(i + 1, last), resolve), "", "</div>", "");
    i = last;
  }
  return [...out, "</div>", ""];
}

// --- Inside a line -------------------------------------------------------------------------------

const EMBED = /!\[\[([^\]]+)\]\]/g;
const WIKI_LINK = /\[\[([^\]]+)\]\]/g;
const LINK = /(!?)\[((?:[^[\]]|\\[[\]])*)\]\(<?([^)\s>]+)>?((?:\s+"[^"]*")?)\)/g;

function inline(line: string, resolve: Resolvers): string {
  // Odd pieces are `code`, left alone.
  return line
    .replace(/[ \t]\^[A-Za-z0-9-]+[ \t]*$/, "") // ^block-ids that links in Lydie point at
    .split(/((?<!`)(?:`+)(?!`).*?(?<!`)`+(?!`))/)
    .map((piece, i) => (i % 2 ? piece : text(piece, resolve)))
    .join("");
}

function text(source: string, resolve: Resolvers): string {
  return source
    .replace(EMBED, (_, inner: string) => {
      const { target, label } = parseWiki(inner);
      if (/^https?:/.test(target)) return `![](${target})`;
      const file = resolve.file(target);
      // "|300" is a width in Obsidian, not a description.
      if (file) return fileMarkup(file, label && !/^\d+(x\d+)?$/.test(label) ? label : null);
      const url = resolve.post(target);
      return url ? `[${label ?? target}](${url})` : "";
    })
    .replace(WIKI_LINK, (_, inner: string) => {
      const { target, heading, label } = parseWiki(inner);
      const shown = label ?? (target || heading || "");
      const hash = heading && !heading.startsWith("^") ? `#${slugify(heading)}` : "";
      const url = target ? resolve.post(target) : "";
      // A link to a page that is not published is only its words.
      return url === null || url + hash === "" ? shown : `[${shown}](${url}${hash})`;
    })
    .replace(LINK, (whole, bang: string, label: string, target: string, title: string) => {
      if (!isLydieFile(target)) return whole;
      const file = resolve.file(target);
      if (!file) return bang ? "" : label;
      return bang ? fileMarkup(file, label || null, title) : `[${label}](${file.url})`;
    })
    .replace(/==(?=\S)(.+?)(?<=\S)==/g, "<mark>$1</mark>");
}

function parseWiki(inner: string): {
  target: string;
  heading: string | null;
  label: string | null;
} {
  // Inside a table the bar is written "\|".
  const [path = "", ...rest] = inner.split(/\\?\|/);
  const [target = "", heading] = path.split("#");
  return {
    target: target.trim(),
    heading: heading?.trim() || null,
    label: rest.join("|").trim() || null,
  };
}

const isLydieFile = (target: string) =>
  /^attachment:/.test(target) || /\/attachments\/[0-9a-f-]{36}/.test(target);

function fileMarkup(file: File, label: string | null, title = ""): string {
  const name = label ?? describe(file.name);
  switch (file.kind) {
    case "image":
      return `![${name.replace(/[[\]]/g, "\\$&")}](${file.url}${title})`;
    case "video":
      return `<video src="${file.url}" controls playsinline preload="metadata"></video>`;
    case "audio":
      return `<audio src="${file.url}" controls preload="metadata"></audio>`;
    case "other":
      return `[${(label ?? file.name).replace(/[[\]]/g, "\\$&")}](${file.url})`;
  }
}

/** "red-boat_2.jpg" → "red boat 2": a better alt text than a file name. */
const describe = (filename: string) =>
  filename
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}
