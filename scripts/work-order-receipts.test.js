// node --test scripts/work-order-receipts.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { test } = require("node:test");

require("ts-node").register({ project: "tsconfig.seed.json", transpileOnly: true });
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});

const {
  deleteNeedsReceiptConfirm,
  receiptDeleteConfirmMessage,
} = require("@/lib/workOrderReceiptFloor");
const {
  workOrderLockBlockMessage,
  workOrderLockBlockers,
  isScrappedExtinguisher,
  clearedScrapFields,
} = require("@/lib/workOrderLockGuard");

test("brisanje placeholdera trazi potvrdu samo kad bi ostalo manje od inicijalne primke", () => {
  assert.equal(deleteNeedsReceiptConfirm({ itemCount: 5, initialQty: 5 }), true);
  assert.equal(deleteNeedsReceiptConfirm({ itemCount: 8, initialQty: 5 }), false);
  assert.equal(deleteNeedsReceiptConfirm({ itemCount: 6, initialQty: 5 }), false);
  assert.equal(deleteNeedsReceiptConfirm({ itemCount: 5, initialQty: 0 }), false);
  assert.match(receiptDeleteConfirmMessage(5), /inicijalnoj primci \(5 kom\)/);
});

test("zakljucavanje odbija prazne placeholdere i neservisane aparate", () => {
  const placeholders = [
    { isPlaceholder: true, extinguisherId: null, servicedAt: null, extinguisher: null },
  ];
  assert.equal(workOrderLockBlockers(placeholders).placeholderCount, 1);
  assert.match(workOrderLockBlockMessage(placeholders) ?? "", /placeholder/);

  const unfinished = [
    {
      isPlaceholder: false,
      extinguisherId: "ex1",
      servicedAt: null,
      extinguisher: { status: "ACTIVE", scrapReason: null, scrappedAt: null },
    },
  ];
  assert.equal(workOrderLockBlockers(unfinished).unfinishedCount, 1);
  assert.match(workOrderLockBlockMessage(unfinished) ?? "", /nije servisiran/);

  const ready = [
    {
      isPlaceholder: false,
      extinguisherId: "ex1",
      servicedAt: new Date(),
      extinguisher: { status: "ACTIVE", scrapReason: null, scrappedAt: null },
    },
    {
      isPlaceholder: false,
      extinguisherId: "ex2",
      servicedAt: null,
      extinguisher: { status: "SCRAPPED", scrapReason: "korozija", scrappedAt: new Date() },
    },
  ];
  assert.equal(workOrderLockBlockMessage(ready), null);
});

test("ponisteni rashod vise nije rashodovan ni za zakljucavanje ni za dokumente", () => {
  const restored = {
    status: "ACTIVE",
    scrapReason: null,
    scrappedAt: null,
  };
  assert.equal(isScrappedExtinguisher(restored), false);
  assert.deepEqual(clearedScrapFields(), restored);

  const stillScrapped = {
    isPlaceholder: false,
    extinguisherId: "ex2",
    servicedAt: new Date(),
    extinguisher: { status: "SCRAPPED", scrapReason: "stari", scrappedAt: new Date() },
  };
  assert.equal(isScrappedExtinguisher(stillScrapped.extinguisher), true);

  const servicedAfterUndo = {
    isPlaceholder: false,
    extinguisherId: "ex2",
    servicedAt: new Date(),
    extinguisher: restored,
  };
  assert.equal(workOrderLockBlockMessage([servicedAfterUndo]), null);
});
