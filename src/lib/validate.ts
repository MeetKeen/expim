export class ValidationError extends Error {}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ValidationError(message);
}

// Upper bounds keep quantity * price within safe integer range.
export const MAX_QUANTITY = 1_000_000;
export const MAX_KOPECKS = 1_000_000_000;

// The round trip rejects dates like 2026-02-31 that Date silently rolls over.
export const isDate = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
export const isQuantity = (v: number) => Number.isInteger(v) && v > 0 && v <= MAX_QUANTITY;
export const isAmount = (v: number) => Number.isInteger(v) && v >= 0 && v <= MAX_KOPECKS;
// Marketplace charges can be negative (refunds and compensations).
export const isSignedAmount = (v: number) => Number.isInteger(v) && Math.abs(v) <= MAX_KOPECKS;
