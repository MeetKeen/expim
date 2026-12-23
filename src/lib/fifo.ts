export type FifoEvent =
  | { type: "purchase"; id: number; date: string; quantity: number; unitCost: number }
  | { type: "sale"; id: number; date: string; quantity: number }
  | { type: "return"; id: number; date: string; quantity: number; saleId: number; saleDate: string };

export interface Lot {
  purchaseId: number | null;
  returnId: number | null;
  date: string;
  quantity: number;
  remaining: number;
  unitCost: number;
}

export interface Consumption {
  saleId: number;
  lotIndex: number;
  quantity: number;
  unitCost: number;
}

// Within one day: purchases, then returns, then sales. A return of a same-day
// sale has to wait until that sale has been processed.
function rank(e: FifoEvent): number {
  if (e.type === "purchase") return 0;
  if (e.type === "sale") return 2;
  return e.saleDate === e.date ? 3 : 1;
}

export function computeFifo(events: FifoEvent[]) {
  const sorted = [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || a.id - b.id,
  );
  const lots: Lot[] = [];
  const consumptions: Consumption[] = [];
  const shortages = new Map<number, number>();
  // Cost portions of each sale that have not been returned yet.
  const returnable = new Map<number, { quantity: number; unitCost: number }[]>();

  for (const e of sorted) {
    if (e.type === "purchase") {
      lots.push({ purchaseId: e.id, returnId: null, date: e.date, quantity: e.quantity, remaining: e.quantity, unitCost: e.unitCost });
    } else if (e.type === "sale") {
      let need = e.quantity;
      const portions: { quantity: number; unitCost: number }[] = [];
      for (let i = 0; i < lots.length && need > 0; i++) {
        const take = Math.min(lots[i].remaining, need);
        if (take === 0) continue;
        lots[i].remaining -= take;
        need -= take;
        consumptions.push({ saleId: e.id, lotIndex: i, quantity: take, unitCost: lots[i].unitCost });
        portions.push({ quantity: take, unitCost: lots[i].unitCost });
      }
      if (need > 0) shortages.set(e.id, need);
      returnable.set(e.id, portions);
    } else {
      // Returned units go back at their original cost, last consumed first.
      const portions = returnable.get(e.saleId) ?? [];
      let need = e.quantity;
      while (need > 0 && portions.length > 0) {
        const last = portions[portions.length - 1];
        const take = Math.min(last.quantity, need);
        lots.push({ purchaseId: null, returnId: e.id, date: e.date, quantity: take, remaining: take, unitCost: last.unitCost });
        last.quantity -= take;
        need -= take;
        if (last.quantity === 0) portions.pop();
      }
    }
  }
  return { lots, consumptions, shortages };
}
