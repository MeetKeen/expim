import { readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";

export interface Period {
  from: string;
  to: string;
}

export const ALL_TIME: Period = { from: "0000-01-01", to: "9999-12-31" };

export interface Totals {
  revenue: number;
  cogs: number;
  commission: number;
  logistics: number;
  advertising: number;
  expenses: number;
  profit: number;
  margin: number | null;
}

type Amounts = Pick<Totals, "revenue" | "cogs" | "commission" | "logistics" | "advertising">;

export interface ReportRow extends Totals {
  productId: number;
  product: string;
  marketplace: string;
}

export function summarize(rows: Amounts[]): Totals {
  const sum = (key: keyof Amounts) => rows.reduce((acc, r) => acc + r[key], 0);
  const revenue = sum("revenue");
  const cogs = sum("cogs");
  const commission = sum("commission");
  const logistics = sum("logistics");
  const advertising = sum("advertising");
  const expenses = commission + logistics + advertising;
  const profit = revenue - cogs - expenses;
  return { revenue, cogs, commission, logistics, advertising, expenses, profit, margin: revenue > 0 ? profit / revenue : null };
}

export function getReport(db: Db, period: Period = ALL_TIME) {
  const sql = readFileSync(path.join(process.cwd(), "db/report.sql"), "utf8");
  const raw = db.prepare(sql).all(period) as (Amounts & { product_id: number; product: string; marketplace: string })[];
  const rows: ReportRow[] = raw.map((r) => ({
    ...summarize([r]),
    productId: r.product_id,
    product: r.product,
    marketplace: r.marketplace,
  }));
  return { rows, totals: summarize(rows) };
}

export type Metric = "revenue" | "cogs" | "expenses" | "profit" | "commission" | "logistics" | "advertising";

export interface DetailLine {
  date: string;
  product: string;
  marketplace: string;
  metric: string;
  amount: number;
  detail: string;
  quantity: number | null;
  unit: number | null;
}

export function getDetails(db: Db, period: Period, metric: Metric, productId?: number, marketplace?: string): DetailLine[] {
  const where = ["l.date BETWEEN @from AND @to"];
  if (metric === "expenses") where.push("l.metric IN ('commission', 'logistics', 'advertising')");
  else if (metric !== "profit") where.push("l.metric = @metric");
  if (productId) where.push("l.product_id = @productId");
  if (marketplace) where.push("l.marketplace = @marketplace");
  return db
    .prepare(
      `SELECT l.date, p.name AS product, l.marketplace, l.metric, l.amount_kopecks AS amount,
              l.detail, l.quantity, l.unit_kopecks AS unit
       FROM report_lines l JOIN products p ON p.id = l.product_id
       WHERE ${where.join(" AND ")}
       ORDER BY l.date, l.sale_id, l.metric`,
    )
    .all({ ...period, metric, productId, marketplace }) as DetailLine[];
}

export interface StockLot {
  productId: number;
  product: string;
  date: string;
  fromReturn: number;
  quantity: number;
  unitCost: number;
}

// Stock as it was at the end of the given day.
export function getStock(db: Db, asOf: string = ALL_TIME.to): StockLot[] {
  return db
    .prepare(
      `SELECT l.product_id AS productId, p.name AS product, l.date, l.return_id IS NOT NULL AS fromReturn,
              l.quantity - COALESCE(SUM(CASE WHEN s.date <= @asOf THEN c.quantity END), 0) AS quantity,
              l.unit_cost_kopecks AS unitCost
       FROM stock_lots l
       JOIN products p ON p.id = l.product_id
       LEFT JOIN fifo_consumptions c ON c.lot_id = l.id
       LEFT JOIN sales s ON s.id = c.sale_id
       WHERE l.date <= @asOf
       GROUP BY l.id
       HAVING l.quantity - COALESCE(SUM(CASE WHEN s.date <= @asOf THEN c.quantity END), 0) > 0
       ORDER BY p.name, l.date, l.id`,
    )
    .all({ asOf }) as StockLot[];
}

export const stockValue = (lots: StockLot[]) => lots.reduce((acc, l) => acc + l.quantity * l.unitCost, 0);
