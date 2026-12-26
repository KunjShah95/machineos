import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { code, email, newPassword, phone, samePassword } from "./validate.ts";

describe("validators", () => {
  it("accepts real values", () => {
    assert.equal(email("owner@works.co.in", {}), null);
    assert.equal(phone("+91 98250 12345", {}), null);
    assert.equal(code("004213", {}), null);
    assert.equal(newPassword("ten-chars!", {}), null);
    assert.equal(samePassword("abc", { password: "abc" }), null);
  });
  it("rejects bad values", () => {
    assert.notEqual(email("owner@works", {}), null);
    assert.notEqual(phone("98250", {}), null);
    assert.notEqual(code("12345", {}), null);
    assert.notEqual(newPassword("short", {}), null);
    assert.notEqual(samePassword("", { password: "" }), null);
  });
});
