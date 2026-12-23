const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

export const rub = (kopecks: number) => `${money.format(kopecks / 100)} ₽`;
export const percent = (v: number | null) => (v === null ? "—" : `${money.format(v * 100)}%`);
export const day = (iso: string) => iso.split("-").reverse().join(".");
export const marketplaceName = (m: string) => (m === "wb" ? "Wildberries" : "Ozon");

export const metricNames: Record<string, string> = {
  revenue: "Выручка",
  cogs: "Себестоимость",
  expenses: "Расходы площадок",
  commission: "Комиссия",
  logistics: "Логистика",
  advertising: "Реклама",
  profit: "Прибыль",
};
