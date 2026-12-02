import assert from "node:assert/strict";
import { test } from "node:test";

import type { Attachment } from "../src/lydie/api.ts";
import { coversOf, findAttachment, parseId } from "../src/lydie/loader.ts";

const ID = "01a1df14-1fa0-3793-242a-43fc6c7617a5";

test("a collection's address or id", () => {
  assert.equal(parseId(`https://app.lydie.co/w/ida/d/posts-${ID.replaceAll("-", "")}`), ID);
  assert.equal(parseId(`https://app.lydie.co/w/ida/d/posts-${ID.replaceAll("-", "")}?v=1`), ID);
  assert.equal(parseId(ID), ID);
  assert.throws(() => parseId("Posts"), /address of your collection/);
});

const file = (id: string, documentId: string | null, filename: string): Attachment => ({
  id,
  documentId,
  filename,
  contentType: "image/png",
  sha256: id,
});

test("a post's own image.png comes before another post's", () => {
  const files = [
    file("1", "b", "image.png"),
    file("2", null, "image.png"),
    file("3", "a", "Image.png"),
  ];
  assert.equal(findAttachment("image.png", files, "a")?.id, "3");
  assert.equal(findAttachment("image.png", files, "c")?.id, "2");
  assert.equal(findAttachment("other.png", files, "a"), null);
});

test("a file by id", () => {
  const files = [file(ID, null, "a.png"), file("2", "a", `scan-${ID.replace("0", "f")}.png`)];
  assert.equal(findAttachment(`attachment:${ID}`, files, "a")?.filename, "a.png");
  assert.equal(findAttachment(files[1]!.filename, files, "a")?.id, "2");
});

test("a cover's colour in Lydie is not a picture", () => {
  assert.deepEqual(coversOf({ cover: "blue", Cover: [ID] }), [ID]);
  assert.deepEqual(coversOf({ Cover: [ID], cover: "#3b82f6" }), [ID]);
  assert.deepEqual(coversOf({ cover: "gradient:dusk" }), []);
  assert.deepEqual(coversOf({ cover: "boat.jpg" }), ["boat.jpg"]);
  assert.deepEqual(coversOf({}), []);
});
