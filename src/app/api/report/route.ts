import { getDb } from "../../../lib/db";
import { periodFrom } from "../../../lib/params";
import { getReport, getStock, stockValue } from "../../../lib/reports";

export const dynamic = "force-dynamic";

// GET /api/report?from=2026-12-01&to=2026-12-31. Money is in kopecks.
export function GET(request: Request) {
  const period = periodFrom(Object.fromEntries(new URL(request.url).searchParams));
  const db = getDb();
  return Response.json({ period, ...getReport(db, period), stockValue: stockValue(getStock(db, period.to)) });
}
