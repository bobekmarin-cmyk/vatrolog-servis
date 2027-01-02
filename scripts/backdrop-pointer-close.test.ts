/**
 * Regresija zatvaranja modala: klik pozadine samo ako početak i kraj pripadaju pozadini.
 *   npx tsx --test scripts/backdrop-pointer-close.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  consumeBackdropClick,
  createBackdropPointerState,
  isEventOnCurrentTarget,
  markBackdropPointerCancel,
  markBackdropPointerDown,
  markBackdropPointerUp,
} from "../src/lib/backdropPointerClose";

function clickAfter(sequence: {
  down: boolean;
  up?: boolean;
  cancel?: boolean;
  click?: boolean;
  enabled?: boolean;
}) {
  const state = createBackdropPointerState();
  markBackdropPointerDown(state, sequence.down);
  if (sequence.cancel) markBackdropPointerCancel(state);
  if (sequence.up !== undefined) markBackdropPointerUp(state, sequence.up);
  return consumeBackdropClick(state, sequence.click ?? true, sequence.enabled ?? true);
}

test("pravi klik pozadine zatvara dijalog", () => {
  assert.equal(clickAfter({ down: true, up: true, click: true }), true);
});

test("povlačenje iz polja na pozadinu ne zatvara", () => {
  assert.equal(clickAfter({ down: false, up: true, click: true }), false);
});

test("povlačenje s pozadine u polje ne zatvara", () => {
  assert.equal(clickAfter({ down: true, up: false, click: true }), false);
});

test("klik unutar panela ne zatvara", () => {
  assert.equal(clickAfter({ down: false, up: false, click: false }), false);
});

test("pointercancel poništava zatvaranje i nakon kasnijeg pointerup", () => {
  const state = createBackdropPointerState();
  markBackdropPointerDown(state, true);
  markBackdropPointerCancel(state);
  markBackdropPointerUp(state, true);
  assert.equal(consumeBackdropClick(state, true, true), false);
});

test("closeOnBackdrop=false ne zatvara ni pravi klik pozadine", () => {
  assert.equal(clickAfter({ down: true, up: true, click: true, enabled: false }), false);
});

test("samo događaj na samoj pozadini broji se kao pozadina", () => {
  const overlay = new EventTarget();
  const input = new EventTarget();
  assert.equal(isEventOnCurrentTarget({ target: overlay, currentTarget: overlay }), true);
  assert.equal(isEventOnCurrentTarget({ target: input, currentTarget: overlay }), false);
});

test("CustomerDialog i Modal koriste pointer početak i kraj, ne goli onClick onClose", () => {
  const customer = readFileSync("src/components/ui/CustomerDialog.tsx", "utf8");
  const modal = readFileSync("src/components/ui/Modal.tsx", "utf8");
  for (const source of [customer, modal]) {
    assert.match(source, /useBackdropPointerClose/);
    assert.match(source, /onPointerDown=\{backdropPointer\.onPointerDown\}/);
    assert.match(source, /onPointerUp=\{backdropPointer\.onPointerUp\}/);
    assert.match(source, /onPointerCancel=\{backdropPointer\.onPointerCancel\}/);
    assert.match(source, /onClick=\{backdropPointer\.onClick\}/);
    assert.equal(source.includes("onClick={onClose}"), source.includes('aria-label="Zatvori"'));
    assert.equal(source.includes("if (closeOnBackdrop) onClose"), false);
  }
  assert.match(customer, /aria-label="Zatvori"/);
  assert.match(customer, /event\.key === "Escape"/);
  assert.match(modal, /closeOnEsc/);
  assert.match(modal, /e\.key === "Escape"/);
});
