import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldShowTriagemCallout } from "./triagem-callout.ts";

test("triagem callout shows for hearing-loss and evaluation topics", () => {
  assert.equal(shouldShowTriagemCallout(["perda-auditiva"]), true);
  assert.equal(shouldShowTriagemCallout(["diagnostico-avaliacao"]), true);
  assert.equal(
    shouldShowTriagemCallout(["tecnologia-conectividade", "perda-auditiva"]),
    true,
  );
});

test("triagem callout stays off for other topics", () => {
  assert.equal(shouldShowTriagemCallout([]), false);
  assert.equal(shouldShowTriagemCallout(["convenios-acesso"]), false);
  assert.equal(shouldShowTriagemCallout(["diagnostico-e-prevencao"]), false);
});
