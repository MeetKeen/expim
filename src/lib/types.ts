export const MARKETPLACES = ["ozon", "wb"] as const;
export type Marketplace = (typeof MARKETPLACES)[number];

export const EXPENSE_TYPES = ["commission", "logistics", "advertising"] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

export type Expenses = Partial<Record<ExpenseType, number>>;
