import type { ExpenseType } from "../types";
import type { MarketplaceBatch } from "./types";

export interface WbResponse {
  sales: {
    srid: string;
    nmId: number;
    saleDt: string;
    qty: number;
    retailPrice: number;
    commissionRub: number;
    deliveryRub: number;
    advertRub: number;
  }[];
  returns: { returnId: string; srid: string; returnDt: string; qty: number }[];
  charges?: { chargeId: string; nmId: number; date: string; type: ExpenseType; sumRub: number }[];
}

const kopecks = (rubles: number) => Math.round(rubles * 100);

export function parseWb(response: WbResponse): MarketplaceBatch {
  return {
    marketplace: "wb",
    sales: response.sales.map((s) => ({
      externalId: s.srid,
      externalSku: String(s.nmId),
      date: s.saleDt.slice(0, 10),
      quantity: s.qty,
      unitPrice: kopecks(s.retailPrice),
      expenses: {
        commission: kopecks(s.commissionRub),
        logistics: kopecks(s.deliveryRub),
        advertising: kopecks(s.advertRub),
      },
      raw: s,
    })),
    returns: response.returns.map((r) => ({
      externalId: r.returnId,
      saleExternalId: r.srid,
      date: r.returnDt.slice(0, 10),
      quantity: r.qty,
      raw: r,
    })),
    charges: (response.charges ?? []).map((c) => ({
      externalId: c.chargeId,
      externalSku: String(c.nmId),
      date: c.date.slice(0, 10),
      type: c.type,
      amount: kopecks(c.sumRub),
      raw: c,
    })),
  };
}
