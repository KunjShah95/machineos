import assert from "node:assert/strict";
import { it } from "node:test";
import { rows } from "./i18n-book.ts";
import { loadBooks, translate } from "./i18n.ts";

it("translates, fills in values, and falls back to English", async () => {
  assert.equal(translate("gu", "Today"), "Today"); // before the translations arrive
  await loadBooks();
  assert.equal(translate("gu", "Today"), "આજે");
  assert.equal(translate("en", "Due {day}", { day: "3 Jan" }), "Due 3 Jan");
  assert.equal(translate("hi", "Not in the list"), "Not in the list");
});
it("has no duplicate or half-translated entries", () => {
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [en, hi, gu] of rows) {
    assert.ok(hi && gu, en);
    assert.equal(holes(hi), holes(en), en);
    assert.equal(holes(gu), holes(en), en);
  }
});
