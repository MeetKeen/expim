import type { Expenses, ExpenseType } from "../types";
import type { MarketplaceBatch } from "./types";

export interface OzonResponse {
  postings: {
    posting_number: string;
    created_at: string;
    product: { sku: string; quantity: number; price: string };
    services: { name: string; price: string }[];
  }[];
  returns: { return_id: string; posting_number: string; returned_at: string; quantity: number }[];
  charges?: { operation_id: string; sku: string; date: string; name: string; price: string }[];
}

const SERVICES = {
  marketplace_commission: "commission",
  delivery: "logistics",
  promotion: "advertising",
} as const;

const kopecks = (rubles: string) => Math.round(Number(rubles) * 100);

function serviceType(name: string): ExpenseType {
  const type = SERVICES[name as keyof typeof SERVICES];
  if (!type) throw new Error(`Unknown Ozon service: ${name}`);
  return type;
}

// Ozon reports charges as negative amounts and refunds as positive ones.
const charge = (price: string) => 0 - kopecks(price);

function sumServices(services: { name: string; price: string }[]): Expenses {
  const expenses: Expenses = {};
  for (const s of services) {
    const type = serviceType(s.name);
    expenses[type] = (expenses[type] ?? 0) + charge(s.price);
  }
  return expenses;
}

export function parseOzon(response: OzonResponse): MarketplaceBatch {
  return {
    marketplace: "ozon",
    sales: response.postings.map((p) => ({
      externalId: p.posting_number,
      externalSku: p.product.sku,
      date: p.created_at.slice(0, 10),
      quantity: p.product.quantity,
      unitPrice: kopecks(p.product.price),
      expenses: sumServices(p.services),
      raw: p,
    })),
    returns: response.returns.map((r) => ({
      externalId: r.return_id,
      saleExternalId: r.posting_number,
      date: r.returned_at.slice(0, 10),
      quantity: r.quantity,
      raw: r,
    })),
    charges: (response.charges ?? []).map((c) => ({
      externalId: c.operation_id,
      externalSku: c.sku,
      date: c.date.slice(0, 10),
      type: serviceType(c.name),
      amount: charge(c.price),
      raw: c,
    })),
  };
}
