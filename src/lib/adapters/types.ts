import type { Expenses, ExpenseType, Marketplace } from "../types";

// Marketplace-independent shape produced by every adapter. Money is in kopecks.
export interface NormalizedSale {
  externalId: string;
  externalSku: string;
  date: string;
  quantity: number;
  unitPrice: number;
  expenses: Expenses;
  raw: unknown;
}

export interface NormalizedReturn {
  externalId: string;
  saleExternalId: string;
  date: string;
  quantity: number;
  raw: unknown;
}

// A charge that is not tied to a sale.
export interface NormalizedCharge {
  externalId: string;
  externalSku: string;
  date: string;
  type: ExpenseType;
  amount: number;
  raw: unknown;
}

export interface MarketplaceBatch {
  marketplace: Marketplace;
  sales: NormalizedSale[];
  returns: NormalizedReturn[];
  charges: NormalizedCharge[];
}
