import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type Db } from "../src/lib/db";
import { addExpense, addPurchase, addReturn, addSale } from "../src/lib/operations";
import { getDetails, getReport, getStock, stockValue, ALL_TIME } from "../src/lib/reports";
import { seed } from "../src/lib/seed";
import { parseOzon, type OzonResponse } from "../src/lib/adapters/ozon";
import { parseWb, type WbResponse } from "../src/lib/adapters/wb";
import { importBatches } from "../src/lib/sync";

const rub = (v: number) => v * 100;

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  seed(db);
});

const productId = (sku: string) => (db.prepare("SELECT id FROM products WHERE sku = ?").get(sku) as { id: number }).id;

describe("control figures", () => {
  it("matches FIFO cost, profit and stock value of the test data", () => {
    const { totals, rows } = getReport(db);
    expect(rows.map((r) => [r.product, r.marketplace, r.cogs, r.profit])).toEqual([
      ["Товар А", "ozon", rub(1800), rub(650)],
      ["Товар А", "wb", rub(1000), rub(200)],
      ["Товар Б", "ozon", rub(1200), rub(760)],
    ]);
    expect(totals).toMatchObject({ revenue: rub(6900), cogs: rub(4000), expenses: rub(1290), profit: rub(1610) });
    expect(totals.margin).toBeCloseTo(0.2333, 4);
    expect(stockValue(getStock(db))).toBe(rub(2800));
  });

  it("filters by period and keeps details equal to totals", () => {
    const period = { from: "2026-12-06", to: "2026-12-06" };
    expect(getReport(db, period).totals).toMatchObject({ revenue: rub(1500), cogs: rub(1000), profit: rub(200) });
    const sum = getDetails(db, ALL_TIME, "cogs").reduce((a, l) => a + l.amount, 0);
    expect(sum).toBe(getReport(db).totals.cogs);
  });

  it("does not duplicate data when imported again", () => {
    seed(db);
    expect(getReport(db).totals.profit).toBe(rub(1610));
  });
});

describe("recalculation", () => {
  it("recomputes FIFO after a backdated purchase", () => {
    addPurchase(db, { productId: productId("A"), date: "2026-11-30", quantity: 1, unitCost: rub(500) });
    expect(getReport(db).totals.profit).toBe(rub(2110));
  });

  it("returns goods to stock at the original cost", () => {
    const sale = db.prepare("SELECT id FROM sales WHERE external_id = 'WB-0001'").get() as { id: number };
    addReturn(db, { saleId: sale.id, date: "2026-12-10", quantity: 1 });
    expect(getReport(db).totals).toMatchObject({ revenue: rub(5400), cogs: rub(3000), profit: rub(1110) });
    expect(stockValue(getStock(db))).toBe(rub(3800));
    expect(() => addReturn(db, { saleId: sale.id, date: "2026-12-11", quantity: 1 })).toThrow();
  });

  it("rejects a manual sale that exceeds the stock and changes nothing", () => {
    const sale = { productId: productId("A"), marketplace: "wb" as const, unitPrice: rub(1500), expenses: {} };
    expect(() => addSale(db, { ...sale, date: "2026-12-08", quantity: 2 })).toThrow("Недостаточно");
    // Backdated sale would steal stock from the later ones.
    expect(() => addSale(db, { ...sale, date: "2026-12-04", quantity: 2 })).toThrow("Недостаточно");
    expect(getReport(db).totals.profit).toBe(rub(1610));
    addSale(db, { ...sale, date: "2026-12-08", quantity: 1 });
    expect(getReport(db).totals.cogs).toBe(rub(5000));
  });
});

const wbSale = { srid: "WB-0001", nmId: 200001, saleDt: "2026-12-06", qty: 1, retailPrice: 1500, commissionRub: 150, deliveryRub: 50, advertRub: 100 };
const wbFeed = (response: Partial<WbResponse>) => importBatches(db, [parseWb({ sales: [], returns: [], ...response })]);
const wbReturn = { returnId: "R-1", srid: "WB-0001", returnDt: "2026-12-10", qty: 1 };
const saleId = () => (db.prepare("SELECT id FROM sales WHERE external_id = 'WB-0001'").get() as { id: number }).id;

describe("marketplace updates", () => {
  it("applies a changed and backdated sale without duplicating it", () => {
    wbFeed({ sales: [{ ...wbSale, saleDt: "2026-12-02", retailPrice: 2000 }] });
    // The sale moved before the Ozon one and takes the cheapest unit.
    expect(getReport(db).totals).toMatchObject({ revenue: rub(7400), cogs: rub(4000), profit: rub(2110) });
    expect(getReport(db, { from: "2026-12-02", to: "2026-12-02" }).totals.cogs).toBe(rub(800));
    expect(db.prepare("SELECT COUNT(*) AS n FROM sales").get()).toEqual({ n: 3 });
  });

  it("does not count a manually entered return twice", () => {
    addReturn(db, { saleId: saleId(), date: "2026-12-09", quantity: 1 });
    wbFeed({ returns: [wbReturn] });
    wbFeed({ returns: [wbReturn] });
    expect(getReport(db).totals).toMatchObject({ revenue: rub(5400), cogs: rub(3000), profit: rub(1110) });
  });

  it("rejects inconsistent returns, keeps the raw response", () => {
    expect(() => wbFeed({ returns: [{ ...wbReturn, qty: 3 }] })).toThrow("возвратов больше");
    expect(() => wbFeed({ returns: [{ ...wbReturn, returnDt: "2026-12-01" }] })).toThrow("раньше продажи");
    expect(getReport(db).totals.profit).toBe(rub(1610));
    expect(db.prepare("SELECT COUNT(*) AS n FROM raw_events WHERE kind = 'return'").get()).toEqual({ n: 1 });
  });

  it("recalculates both products when a return moves between sales", () => {
    wbFeed({ returns: [wbReturn] });
    wbFeed({ returns: [{ ...wbReturn, srid: "WB-0002" }], sales: [{ ...wbSale, srid: "WB-0002", nmId: 200002 }] });
    const returnLots = db.prepare("SELECT product_id AS id FROM stock_lots WHERE return_id IS NOT NULL").all();
    expect(returnLots).toEqual([{ id: productId("B") }]);
  });

  it("sums repeated Ozon services, treats positive ones as refunds", () => {
    const response: OzonResponse = {
      postings: [{
        posting_number: "X", created_at: "2026-12-08", product: { sku: "OZ-100001", quantity: 1, price: "1" },
        services: [{ name: "delivery", price: "-100" }, { name: "delivery", price: "-50" }, { name: "promotion", price: "20" }],
      }],
      returns: [],
    };
    expect(parseOzon(response).sales[0].expenses).toEqual({ logistics: rub(150), advertising: rub(-20) });
  });

  it("imports and accepts charges that have no sale", () => {
    const charge = { chargeId: "C-1", nmId: 200001, date: "2026-12-09", type: "advertising" as const, sumRub: 100 };
    wbFeed({ charges: [charge] });
    wbFeed({ charges: [charge] });
    addExpense(db, { productId: productId("B"), marketplace: "ozon", date: "2026-12-09", type: "logistics", amount: rub(10) });
    expect(getReport(db).totals.profit).toBe(rub(1500));
  });
});

describe("edge cases", () => {
  it("keeps drill-down equal to totals for a period, product and marketplace", () => {
    addReturn(db, { saleId: saleId(), date: "2026-12-10", quantity: 1 });
    const period = { from: "2026-12-06", to: "2026-12-10" };
    for (const row of getReport(db, period).rows) {
      const sum = getDetails(db, period, "cogs", row.productId, row.marketplace).reduce((a, l) => a + l.amount, 0);
      expect(sum).toBe(row.cogs);
    }
  });

  it("values stock as of a date", () => {
    expect(stockValue(getStock(db, "2026-12-04"))).toBe(rub(6800));
    expect(stockValue(getStock(db, "2026-12-05"))).toBe(rub(5000));
  });

  it("shows no margin when period revenue is negative", () => {
    addReturn(db, { saleId: saleId(), date: "2026-12-10", quantity: 1 });
    expect(getReport(db, { from: "2026-12-10", to: "2026-12-10" }).totals.margin).toBeNull();
  });

  it("rejects impossible dates and absurd quantities", () => {
    const purchase = { productId: productId("A"), date: "2026-12-10", quantity: 1, unitCost: rub(1) };
    expect(() => addPurchase(db, { ...purchase, date: "2026-02-31" })).toThrow("дата");
    expect(() => addPurchase(db, { ...purchase, quantity: 1e20 })).toThrow("Количество");
  });
});
