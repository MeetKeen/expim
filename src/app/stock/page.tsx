import { getDb } from "../../lib/db";
import { day, rub } from "../../lib/format";
import { param, periodFrom, type SearchParams } from "../../lib/params";
import { getStock, stockValue } from "../../lib/reports";

export const dynamic = "force-dynamic";

export default async function Stock({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const lots = getStock(getDb(), periodFrom(params).to);
  const products = [...new Set(lots.map((l) => l.productId))].map((id) => lots.filter((l) => l.productId === id));

  return (
    <>
      <h1>Остатки</h1>
      <section>
        <form className="row" key={param(params, "to")}>
          <label>На дату<input type="date" name="to" defaultValue={param(params, "to")} /></label>
          <button>Показать</button>
        </form>
      </section>
      <div className="tiles" data-tour="stock">
        <div className="tile tile-hero"><span>Деньги в остатках</span><b>{rub(stockValue(lots))}</b></div>
      </div>
      {products.map((items) => (
        <section key={items[0].productId}>
          <h2>
            {items[0].product}: {items.reduce((a, l) => a + l.quantity, 0)} шт. на {rub(stockValue(items))}
          </h2>
          <div className="table-scroll">
          <table className="fixed lots">
            <colgroup>
              <col className="name" />
              <col span={3} />
            </colgroup>
            <thead>
              <tr><th>Партия</th><th className="num">Остаток</th><th className="num">Цена</th><th className="num">Стоимость</th></tr>
            </thead>
            <tbody>
              {items.map((l, i) => (
                <tr key={i}>
                  <td>{l.fromReturn ? "Возврат" : "Поступление"} от {day(l.date)}</td>
                  <td className="num">{l.quantity} шт.</td>
                  <td className="num">{rub(l.unitCost)}</td>
                  <td className="num">{rub(l.quantity * l.unitCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      ))}
      {lots.length === 0 && <section>Остатков нет.</section>}
    </>
  );
}
