import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { licenseAllowed, toQuestionImage, thumbUrl } from "../scripts/fetch-photos.mjs";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/commons-flag-of-poland.json", import.meta.url), "utf8"));

test("licenseAllowed: whitelist", () => {
  for (const ok of ["CC BY-SA 4.0", "CC BY 2.0", "CC BY-SA 3.0", "CC0", "CC0 1.0", "Public domain", "CC BY 4.0"])
    assert.equal(licenseAllowed(ok), true, ok);
  for (const no of ["CC BY-NC 2.0", "CC BY-ND 2.0", "CC BY-NC-SA 3.0", "Fair use", "", undefined, "All rights reserved"])
    assert.equal(licenseAllowed(no), false, String(no));
});

test("toQuestionImage: real Commons response", () => {
  const img = toQuestionImage(fixture);
  assert.equal(img.kind, "photo");
  assert.equal(img.license, "Public domain");
  assert.equal(img.sourceUrl, "https://commons.wikimedia.org/wiki/File:Flag_of_Poland.svg");
  assert.equal(typeof img.credit, "string");
  assert.ok(img.credit.length > 0);
  assert.match(thumbUrl(fixture), /^https:\/\//);
});

function resp(artist, license) {
  return { query: { pages: { 1: { title: "File:X.jpg", imageinfo: [{
    thumburl: "https://upload.wikimedia.org/x.jpg",
    descriptionurl: "https://commons.wikimedia.org/wiki/File:X.jpg",
    extmetadata: { Artist: { value: artist }, LicenseShortName: { value: license } },
  }] } } } };
}

test("toQuestionImage: strips HTML and entities from credit", () => {
  const img = toQuestionImage(resp('<a href="//commons.wikimedia.org/wiki/User:A">Jan &amp; Anna K&#252;hn</a>', "CC BY-SA 4.0"));
  assert.equal(img.credit, "Jan & Anna Kühn");
  assert.equal(img.license, "CC BY-SA 4.0");
});

test("toQuestionImage: disallowed license throws", () => {
  assert.throws(() => toQuestionImage(resp("Bob", "CC BY-NC 2.0")), /CC BY-NC 2\.0/);
});

test("toQuestionImage: missing page throws", () => {
  assert.throws(() => toQuestionImage({ query: { pages: { "-1": { title: "File:Nope.jpg", missing: "" } } } }));
});

// --- main() mit injiziertem fetch/Dateisystem ---
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync as rf } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { main, RejectedError } from "../scripts/fetch-photos.mjs";

const quiet = { warn() {}, log() {} };
function setup(questions) {
  const root = mkdtempSync(path.join(tmpdir(), "photos-"));
  mkdirSync(path.join(root, "data", "q"), { recursive: true });
  const fp = path.join(root, "data", "q", "x.json");
  writeFileSync(fp, JSON.stringify(questions, null, 2) + "\n");
  return { root, fp };
}
const photoQ = () => ({ id: "q1", chapter: "x", tier: 1, image: { kind: "photo", commons: "File:X.jpg" }, answer: "PL", distractors: ["A", "B", "C"], explain: "e" });
const noWait = async () => {};

test("main: 429 forever leaves the question untouched", async () => {
  const { root, fp } = setup([photoQ()]);
  const before = rf(fp, "utf8");
  let calls = 0;
  const fetchFn = async () => { calls++; return { ok: false, status: 429, headers: new Headers({ "retry-after": "1" }) }; };
  const r = await main({ fetchFn, root, wait: noWait, sharpFn: () => { throw new Error("no"); }, log: quiet });
  assert.deepEqual(r, { done: 0, missing: 0, retry: 1 });
  assert.equal(calls, 4);
  assert.equal(rf(fp, "utf8"), before);
});

test("main: network exception leaves the question untouched", async () => {
  const { root, fp } = setup([photoQ()]);
  const before = rf(fp, "utf8");
  const fetchFn = async () => { throw new TypeError("fetch failed"); };
  const r = await main({ fetchFn, root, wait: noWait, sharpFn: () => {}, log: quiet });
  assert.equal(r.retry, 1);
  assert.equal(rf(fp, "utf8"), before);
});

test("main: disallowed license downgrades to missing", async () => {
  const { root, fp } = setup([photoQ()]);
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => resp("Bob", "CC BY-NC 2.0") });
  const r = await main({ fetchFn, root, wait: noWait, sharpFn: () => {}, log: quiet });
  assert.equal(r.missing, 1);
  const q = JSON.parse(rf(fp, "utf8"))[0];
  assert.equal(q.image.kind, "missing");
  assert.equal(q.missingLabel, "X.jpg");
});

test("main: file missing on Commons downgrades to missing", async () => {
  const { root, fp } = setup([photoQ()]);
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => ({ query: { pages: { "-1": { title: "File:X.jpg", missing: "" } } } }) });
  await main({ fetchFn, root, wait: noWait, sharpFn: () => {}, log: quiet });
  assert.equal(JSON.parse(rf(fp, "utf8"))[0].image.kind, "missing");
});

test("main: success writes src and is idempotent afterwards", async () => {
  const { root, fp } = setup([photoQ()]);
  const fetchFn = async (url) => url.includes("api.php")
    ? { ok: true, status: 200, json: async () => resp("A", "CC BY 4.0") }
    : { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) };
  const sharpFn = () => { const o = { resize: () => o, webp: () => o, toFile: async () => {} }; return o; };
  const r = await main({ fetchFn, root, wait: noWait, sharpFn, log: quiet });
  assert.equal(r.done, 1);
  const q = JSON.parse(rf(fp, "utf8"))[0];
  assert.equal(q.image.src, "img/photos/q1.webp");
  assert.equal(q.image.commons, "File:X.jpg");
  const after = rf(fp, "utf8");
  await main({ fetchFn: async () => { throw new Error("no network expected"); }, root, wait: noWait, sharpFn, log: quiet });
  assert.equal(rf(fp, "utf8"), after);
});

test("RejectedError is exported", () => assert.ok(new RejectedError("x") instanceof Error));
