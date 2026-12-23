import { ALL_TIME, type Period } from "./reports";
import { isDate } from "./validate";

export type SearchParams = Record<string, string | string[] | undefined>;

export const param = (params: SearchParams, key: string): string => {
  const value = params[key];
  return typeof value === "string" ? value : "";
};

const date = (v: string, fallback: string) => (isDate(v) ? v : fallback);

// Reversed bounds are swapped; `isReversed` lets the page say so.
export const isReversed = (params: SearchParams) => {
  const from = param(params, "from");
  const to = param(params, "to");
  return isDate(from) && isDate(to) && from > to;
};

export const periodFrom = (params: SearchParams): Period => {
  const from = date(param(params, "from"), ALL_TIME.from);
  const to = date(param(params, "to"), ALL_TIME.to);
  return from > to ? { from: to, to: from } : { from, to };
};
