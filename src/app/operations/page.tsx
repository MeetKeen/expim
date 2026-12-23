import Link from "next/link";
import { getDb } from "../../lib/db";
import { day, marketplaceName, metricNames, rub } from "../../lib/format";
import { isReversed, param, periodFrom, type SearchParams } from "../../lib/params";
import { getCharges, getListings, getProducts, getPurchases, getReturns, getSales } from "../../lib/queries";
import { EXPENSE_TYPES, MARKETPLACES } from "../../lib/types";
import { SubmitButton } from "../submit-button";
import { createExpense, createPurchase, createReturn, createSale, sync } from "./actions";

export const dynamic = "force-dynamic";

export default async function Operations({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = getDb();
  const period = periodFrom(params);
  const products = getProducts(db);
  const purchases = getPurchases(db, period);
  const sales = getSales(db, period);
  const returns = getReturns(db, period);
  const charges = getCharges(db, period);
  const listings = getListings(db);

  const productSelect = (
    <label>Товар
      <select name="productId">{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    </label>
  );
  const marketplaceSelect = (
    <label>Площадка
      <select name="marketplace">{MARKETPLACES.map((m) => <option key={m} value={m}>{marketplaceName(m)}</option>)}</select>
    </label>
  );
  const dateInput = <label>Дата<input type="date" name="date" required /></label>;
  const quantityInput = <label>Количество<input type="number" name="quantity" min={1} step={1} required /></label>;
  const moneyInput = (name: string, title: string, required = false) => (
    <label>{title}<input type="number" name={name} min={0} step="0.01" required={required} /></label>
  );

  return (
    <>
      <h1>Операции</h1>
      {param(params, "ok") && <div className="notice" role="status">{param(params, "ok")}</div>}
      {param(params, "error") && <div className="notice error" role="alert">{param(params, "error")}</div>}

      <section data-tour="add">
        <h2>Новое поступление</h2>
        <form className="form-grid" action={createPurchase}>
          {productSelect}{dateInput}{quantityInput}
          {moneyInput("unitCost", "Цена закупки, ₽", true)}
          <SubmitButton>Добавить</SubmitButton>
        </form>
      </section>

      <section>
        <h2>Новая продажа</h2>
        <form className="form-grid" action={createSale}>
          {productSelect}
          {marketplaceSelect}
          {dateInput}{quantityInput}
          {moneyInput("unitPrice", "Цена за единицу, ₽", true)}
          {moneyInput("commission", "Комиссия, ₽")}
          {moneyInput("logistics", "Логистика, ₽")}
          {moneyInput("advertising", "Реклама, ₽")}
          <SubmitButton>Добавить</SubmitButton>
        </form>
      </section>

      <section>
        <h2>Расход без привязки к продаже</h2>
        <form className="form-grid" action={createExpense}>
          {productSelect}
          {marketplaceSelect}
          {dateInput}
          <label>Статья
            <select name="type">{EXPENSE_TYPES.map((t) => <option key={t} value={t}>{metricNames[t]}</option>)}</select>
          </label>
          {moneyInput("amount", "Сумма, ₽", true)}
          <SubmitButton>Добавить</SubmitButton>
        </form>
      </section>

      <section>
        <form className="row" key={`${param(params, "from")}:${param(params, "to")}`}>
          <label>С<input type="date" name="from" defaultValue={param(params, "from")} /></label>
          <label>По<input type="date" name="to" defaultValue={param(params, "to")} /></label>
          <button>Показать</button>
          <Link className="button-secondary" href="/operations">Весь период</Link>
        </form>
      </section>
      {isReversed(params) && <div className="notice">Дата начала позже даты окончания: границы периода поменяны местами.</div>}

      <section>
        <h2>Поступления</h2>
        <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Дата</th><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th><th className="num">Сумма</th></tr>
          </thead>
          <tbody>
            {purchases.map((p) => (
              <tr key={p.id}>
                <td>{day(p.date)}</td><td>{p.product}</td><td className="num">{p.quantity}</td>
                <td className="num">{rub(p.unitCost)}</td><td className="num">{rub(p.quantity * p.unitCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Продажи</h2>
          <form action={sync} data-tour="sync"><SubmitButton>Загрузить данные Ozon и WB</SubmitButton></form>
        </div>
        <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Дата</th><th>Площадка</th><th>Товар</th><th className="num">Кол-во</th><th className="num">Цена</th>
              <th className="num">Себестоимость FIFO</th><th className="num">Расходы</th><th className="col-return">Возврат</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>{day(s.date)}</td>
                <td>{marketplaceName(s.marketplace)}{s.manual ? <span className="muted"> · вручную</span> : null}</td>
                <td>{s.product}</td>
                <td className="num">{s.quantity}</td>
                <td className="num">{rub(s.unitPrice)}</td>
                <td className="num">
                  {rub(s.cogs)}
                  {s.covered < s.quantity && <div className="bad">неполная: нет {s.quantity - s.covered} шт.</div>}
                </td>
                <td className="num">{rub(s.expenses)}</td>
                <td>
                  {s.returned > 0 && <div className="muted">возвращено {s.returned} шт.</div>}
                  {s.returned < s.quantity && (
                    <details>
                      <summary>оформить</summary>
                      <form className="return-form" action={createReturn}>
                        <input type="hidden" name="saleId" value={s.id} />
                        <input type="date" name="date" min={s.date} defaultValue={s.date} required aria-label="Дата возврата" />
                        <input type="number" name="quantity" min={1} max={s.quantity - s.returned} defaultValue={1} required aria-label="Количество" />
                        <SubmitButton>Вернуть</SubmitButton>
                      </form>
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      <section>
        <h2>Возвраты</h2>
        <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Дата</th><th>Площадка</th><th>Товар</th><th className="num">Кол-во</th><th>Продажа</th></tr>
          </thead>
          <tbody>
            {returns.map((r) => (
              <tr key={r.id}>
                <td>{day(r.date)}</td>
                <td>{marketplaceName(r.marketplace)}{r.manual ? <span className="muted"> · вручную</span> : null}</td>
                <td>{r.product}</td><td className="num">{r.quantity}</td><td>№{r.saleId}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {returns.length === 0 && <p className="muted">Возвратов за период нет.</p>}
      </section>

      <section>
        <h2>Расходы без привязки к продаже</h2>
        <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Дата</th><th>Площадка</th><th>Товар</th><th>Статья</th><th className="num">Сумма</th></tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <tr key={c.id}>
                <td>{day(c.date)}</td>
                <td>{marketplaceName(c.marketplace)}{c.manual ? <span className="muted"> · вручную</span> : null}</td>
                <td>{c.product}</td><td>{metricNames[c.type]}</td><td className="num">{rub(c.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {charges.length === 0 && <p className="muted">Таких расходов за период нет.</p>}
      </section>

      <section>
        <h2>Артикулы на площадках</h2>
        <div className="table-scroll">
        <table>
          <thead><tr><th>Товар</th><th>Площадка</th><th>Артикул</th></tr></thead>
          <tbody>
            {listings.map((l) => (
              <tr key={`${l.marketplace}:${l.externalSku}`}>
                <td>{l.product}</td><td>{marketplaceName(l.marketplace)}</td><td>{l.externalSku}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>
    </>
  );
}
