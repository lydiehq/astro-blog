import assert from "node:assert/strict";
import { test } from "node:test";

import { slugify, toSiteMarkdown } from "../src/lydie/markdown.ts";

const FILES = {
  "boat.jpg": { kind: "image", url: "./abc.jpg", name: "red-boat.jpg" },
  "attachment:1": { kind: "image", url: "./abc.jpg", name: "red-boat.jpg" },
  "launch.mp4": { kind: "video", url: "/lydie/def.mp4", name: "launch.mp4" },
  "plan.pdf": { kind: "other", url: "/lydie/ghi.pdf", name: "plan.pdf" },
} as const;

const convert = (markdown: string) =>
  toSiteMarkdown(markdown, {
    file: (reference) => FILES[reference as keyof typeof FILES] ?? null,
    post: (title) => (title === "Spring" ? "/posts/spring/" : null),
  }).trim();

const cases: [name: string, from: string, to: string][] = [
  [
    "plain Markdown is left alone",
    "# Hi\n\n- [x] a *b* **c** | d",
    "# Hi\n\n- [x] a *b* **c** | d",
  ],
  ["an image by name", "![[boat.jpg]]", "![red boat](./abc.jpg)"],
  ["an image with a description", "![[boat.jpg|A boat]]", "![A boat](./abc.jpg)"],
  ["an image with a width", "![[boat.jpg|300]]", "![red boat](./abc.jpg)"],
  ["an image by id", "![A boat](attachment:1)", "![A boat](./abc.jpg)"],
  ["an image from elsewhere", "![A](https://x.co/a.png)", "![A](https://x.co/a.png)"],
  ["an image that is gone", "a\n\n![[gone.jpg]]\n\nb", "a\n\n\n\nb"],
  ["a file", "![[plan.pdf]]", "[plan.pdf](/lydie/ghi.pdf)"],
  ["a link to a post", "See [[Spring]].", "See [Spring](/posts/spring/)."],
  ["a link with words", "See [[Spring|last year]].", "See [last year](/posts/spring/)."],
  ["a link to a heading", "[[Spring#The hull|hull]]", "[hull](/posts/spring/#the-hull)"],
  ["a link on the same page", "[[#The hull]]", "[The hull](#the-hull)"],
  ["a link to a private page is its words", "[[Budget]] and [[Budget|money]]", "Budget and money"],
  ["a comment", "a %%private%% b", "a  b"],
  ["a comment over lines", "a\n\n%%\nprivate\n\n`code`\n%%\n\nb", "a\n\n\n\nb"],
  ["percent signs in code", "`%%a%%`\n\n```\n%%b%%\n```", "`%%a%%`\n\n```\n%%b%%\n```"],
  ["a lone %%", "100%% sure", "100%% sure"],
  ["a block id", "Some text ^abc-1", "Some text"],
  ["a highlight", "a ==b c== d", "a <mark>b c</mark> d"],
  ["not a highlight", "a == b and c == d", "a == b and c == d"],
  ["inline code", "`[[Spring]]` ==x==", "`[[Spring]]` <mark>x</mark>"],
  [
    "a code block",
    "~~~md\n![[boat.jpg]]\n> [!note] x\n~~~",
    "~~~md\n![[boat.jpg]]\n> [!note] x\n~~~",
  ],
  ["a link in a table", "| [[Spring\\|a]] |\n| --- |", "| [a](/posts/spring/) |\n| --- |"],
];
for (const [name, from, to] of cases) test(name, () => assert.equal(convert(from), to));

test("a video plays", () =>
  assert.match(convert("![[launch.mp4]]"), /^<video src="\/lydie\/def\.mp4" controls/));

test("an italic line under an image is its caption", () => {
  const html = convert("![[boat.jpg]]\n\n*Alma, before*\n\nThen");
  assert.match(
    html,
    /^<figure>\n\n!\[red boat\]\(\.\/abc\.jpg\)\n\n<figcaption>\n\nAlma, before\n\n<\/figcaption>/,
  );
  assert.match(html, /Then$/);
});

test("a paragraph that only starts in italics is not a caption", () => {
  assert.doesNotMatch(convert("![[boat.jpg]]\n\n*Alma* is old"), /figure/);
  assert.doesNotMatch(convert("![[boat.jpg]]\n\n**Alma**"), /figure/);
});

test("a callout", () => {
  const html = convert("> [!tip] Wet wood\n> Use [[Spring]].\n> \n> - a\n\nafter");
  assert.match(html, /^<aside class="callout" data-kind="tip">/);
  assert.match(html, /Wet wood/);
  assert.match(html, /\nUse \[Spring\]\(\/posts\/spring\/\)\.\n\n- a\n/);
  assert.match(html, /<\/aside>\n+after$/);
});

test("a toggle", () => {
  const html = convert("> [!toggle]-\n> More\n> \n> Hidden");
  assert.match(html, /^<details>\n<summary>\n\nMore\n\n<\/summary>/);
  assert.match(html, /Hidden/);
});

test("columns", () => {
  const html = convert(
    '::::columns\n:::column{width="40%"}\n![[boat.jpg]]\n:::\n\n:::column\nright\n:::\n::::\n\nafter',
  );
  assert.equal(html.match(/<div>/g)?.length, 2);
  assert.doesNotMatch(html, /:::/);
  assert.match(html, /after$/);
});

test("slugs", () => {
  assert.equal(slugify("A new plank, for Alma!"), "a-new-plank-for-alma");
  assert.equal(slugify("Smørrebrød på Åland"), "smorrebrod-pa-aland");
});
