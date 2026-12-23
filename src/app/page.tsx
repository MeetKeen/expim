import Link from "next/link";
import { getDb } from "../lib/db";
import { day, marketplaceName, metricNames, percent, rub } from "../lib/format";
import { isReversed, param, periodFrom, type SearchParams } from "../lib/params";
import { getDetails, getReport, getStock, stockValue, summarize, type Metric, type ReportRow } from "../lib/reports";
import { EXPENSE_TYPES } from "../lib/types";

export const dynamic = "force-dynamic";

function group(rows: ReportRow[], key: (r: ReportRow) => string) {
  const groups = new Map<string, ReportRow[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  return [...groups.values()]
    .map((items) => ({ first: items[0], ...summarize(items) }))
    .sort((a, b) => b.profit - a.profit);
}

export default async function Overview({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const period = periodFrom(params);
  const db = getDb();
  const { rows, totals } = getReport(db, period);
  const stock = stockValue(getStock(db, period.to));

  const metric = param(params, "metric") as Metric | "";
  const productId = Number(param(params, "product")) || undefined;
  const marketplace = param(params, "marketplace") || undefined;
  const details = metric && Object.hasOwn(metricNames, metric) ? getDetails(db, period, metric, productId, marketplace) : null;
  // In a profit drill-down costs are subtracted, so show them with a minus.
  const signed = (m: string, amount: number) => (metric === "profit" && m !== "revenue" ? -amount : amount);

  const href = (extra: Record<string, string | number>) => {
    const q = new URLSearchParams();
    for (const key of ["from", "to"]) if (param(params, key)) q.set(key, param(params, key));
    for (const [k, v] of Object.entries(extra)) q.set(k, String(v));
    return `/?${q}#details`;
  };
  const closeQuery = new URLSearchParams(
    ["from", "to"].filter((key) => param(params, key)).map((key) => [key, param(params, key)]),
  ).toString();
  const cell = (value: number, m: Metric, filter: Record<string, string | number>) => (
    <td className="num">
      <Link className={value < 0 ? "bad" : undefined} href={href({ metric: m, ...filter })}>{rub(value)}</Link>
    </td>
  );

  const breakdown = (block: string, title: string, items: ReturnType<typeof group>, label: (r: ReportRow) => string, filter: (r: ReportRow) => Record<string, string | number>) => (
    <section data-block={block} data-tour={block}>
      <h2>{title}</h2>
      <div className="table-scroll">
      <table className="fixed breakdown">
        <colgroup>
          <col className="name" />
          <col span={5} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            <th className="num">Выручка</th>
            <th className="num">Себестоимость</th>
            <th className="num">Расходы</th>
            <th className="num">Прибыль</th>
            <th className="num">Маржа</th>
          </tr>
        </thead>
        <tbody>
          {items.map((g) => (
            <tr key={label(g.first)}>
              <th scope="row">{label(g.first)}</th>
              {cell(g.revenue, "revenue", filter(g.first))}
              {cell(g.cogs, "cogs", filter(g.first))}
              {cell(g.expenses, "expenses", filter(g.first))}
              {cell(g.profit, "profit", filter(g.first))}
              <td className={`num ${g.profit < 0 ? "bad" : "good"}`}>{percent(g.margin)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );

  const maxExpense = Math.max(1, ...EXPENSE_TYPES.map((t) => totals[t]));

  return (
    <>
      <h1>Обзор</h1>
      <section data-tour="period">
        {/* The key resets the inputs after client-side navigation to another period. */}
        <form className="row" key={`${param(params, "from")}:${param(params, "to")}`}>
          <label>С<input type="date" name="from" defaultValue={param(params, "from")} /></label>
          <label>По<input type="date" name="to" defaultValue={param(params, "to")} /></label>
          <button>Показать</button>
          <Link className="button-secondary" href="/">Весь период</Link>
        </form>
      </section>
      {isReversed(params) && <div className="notice">Дата начала позже даты окончания: границы периода поменяны местами.</div>}

      <div className="tiles" data-tour="tiles">
        <Link className="tile tile-hero" href={href({ metric: "profit" })}>
          <span>Прибыль</span>
          <b className={totals.profit < 0 ? "bad" : "good"}>{rub(totals.profit)}</b>
          <small>Выручка − себестоимость − расходы</small>
        </Link>
        <Link className="tile tile-side" href={href({ metric: "profit" })}>
          <span>Маржинальность</span>
          <b>{percent(totals.margin)}</b>
          <small>Прибыль с каждого рубля выручки</small>
        </Link>
        <Link className="tile tile-side" href={closeQuery ? `/stock?${closeQuery}` : "/stock"}>
          <span>Деньги в остатках</span>
          <b>{rub(stock)}</b>
          <small>Закупочная стоимость непроданного</small>
        </Link>
        {(["revenue", "cogs", "expenses"] as const).map((m) => (
          <Link key={m} className="tile" href={href({ metric: m })}>
            <span>{metricNames[m]}</span>
            <b>{rub(totals[m])}</b>
          </Link>
        ))}
      </div>
      <p className="hint">Нажмите на любую сумму, чтобы увидеть операции, из которых она сложена.</p>

      {breakdown("products", "Товары", group(rows, (r) => String(r.productId)), (r) => r.product, (r) => ({ product: r.productId }))}
      {breakdown("marketplaces", "Площадки", group(rows, (r) => r.marketplace), (r) => marketplaceName(r.marketplace), (r) => ({ marketplace: r.marketplace }))}
      {breakdown(
        "matrix",
        "Товар × площадка",
        group(rows, (r) => `${r.productId}:${r.marketplace}`),
        (r) => `${r.product} · ${marketplaceName(r.marketplace)}`,
        (r) => ({ product: r.productId, marketplace: r.marketplace }),
      )}

      <section data-block="expenses" data-tour="expenses">
        <h2>Структура расходов</h2>
        <table className="expenses">
          <tbody>
            {[...EXPENSE_TYPES].sort((a, b) => totals[b] - totals[a]).map((t) => (
              <tr key={t}>
                <th scope="row">{metricNames[t]}</th>
                <td><div aria-hidden="true" className="bar" style={{ width: `${(totals[t] / maxExpense) * 100}%` }} /></td>
                {cell(totals[t], t, {})}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {details && metric && (
        <section id="details">
          <div className="section-head">
            <h2>
              Из чего сложено: {metricNames[metric]}
              {productId && `, ${rows.find((r) => r.productId === productId)?.product ?? ""}`}
              {marketplace && `, ${marketplaceName(marketplace)}`}
            </h2>
            <Link className="button-secondary" href={closeQuery ? `/?${closeQuery}` : "/"} scroll={false}>Закрыть</Link>
          </div>
          <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Дата</th><th>Товар</th><th>Площадка</th><th>Статья</th><th>Операция</th>
                <th className="num">Расчёт</th><th className="num">Сумма</th>
              </tr>
            </thead>
            <tbody>
              {details.map((l, i) => (
                <tr key={i}>
                  <td>{day(l.date)}</td>
                  <td>{l.product}</td>
                  <td>{marketplaceName(l.marketplace)}</td>
                  <td>{metricNames[l.metric]}</td>
                  <td>{l.detail}</td>
                  <td className="num muted">{l.quantity !== null && l.unit !== null && `${l.quantity} × ${rub(l.unit)}`}</td>
                  <td className="num">{rub(signed(l.metric, l.amount))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={6}>Итого</th>
                <td className="num"><strong>{rub(details.reduce((a, l) => a + signed(l.metric, l.amount), 0))}</strong></td>
              </tr>
            </tfoot>
          </table>
          </div>
        </section>
      )}
    </>
  );
}
