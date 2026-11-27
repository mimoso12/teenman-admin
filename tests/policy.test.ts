import { test } from "node:test";
import assert from "node:assert/strict";
import { isFounder, pageNumber, searchTerm } from "../src/lib/policy";
test("somente o e-mail exato configurado tem autorização", () => {
  const expected = "founder@teenman.com";
  assert.equal(isFounder(expected, expected, expected), true);
  for (const email of [
    undefined,
    "",
    "other@teenman.com",
    "Founder@teenman.com",
    " founder@teenman.com",
  ])
    assert.equal(isFounder(email, expected, expected), false);
  assert.equal(isFounder(undefined, undefined, undefined), false);
  assert.equal(isFounder(expected, undefined, expected), false);
  assert.equal(isFounder(expected, expected, undefined), false);
  assert.equal(isFounder(expected, expected, "other@teenman.com"), false);
});
test("paginação rejeita valores negativos, frações e limites excessivos", () => {
  assert.equal(pageNumber(null), 1);
  assert.equal(pageNumber("2"), 2);
  for (const value of ["0", "-1", "1.5", "NaN", "100001", ""])
    assert.equal(pageNumber(value), null);
});
test("busca aceita @username e limita o tamanho sem alterar o nome", () => {
  assert.equal(searchTerm("  @teenman_user  "), "teenman_user");
  assert.equal(searchTerm("João da Silva"), "João da Silva");
  assert.equal(searchTerm("a".repeat(100)).length, 80);
});
