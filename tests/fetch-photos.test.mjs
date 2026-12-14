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
