"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "../../lib/db";
import { addExpense, addPurchase, addReturn, addSale, ValidationError } from "../../lib/operations";
import { syncMarketplaces } from "../../lib/sync";
import type { ExpenseType, Marketplace } from "../../lib/types";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
// Empty required fields must fail validation instead of turning into zero.
const num = (form: FormData, key: string) => (text(form, key) === "" ? NaN : Number(text(form, key)));
const kopecks = (form: FormData, key: string) => Math.round(num(form, key) * 100);
const optionalKopecks = (form: FormData, key: string) => (text(form, key) === "" ? 0 : kopecks(form, key));

function run(message: string, action: () => void): never {
  let query = `ok=${encodeURIComponent(message)}`;
  try {
    action();
    revalidatePath("/", "layout");
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    query = `error=${encodeURIComponent(e.message)}`;
  }
  redirect(`/operations?${query}`);
}

export async function createPurchase(form: FormData) {
  run("Поступление добавлено, показатели пересчитаны", () =>
    addPurchase(getDb(), {
      productId: num(form, "productId"),
      date: text(form, "date"),
      quantity: num(form, "quantity"),
      unitCost: kopecks(form, "unitCost"),
    }),
  );
}

export async function createSale(form: FormData) {
  run("Продажа добавлена, показатели пересчитаны", () =>
    addSale(getDb(), {
      productId: num(form, "productId"),
      marketplace: text(form, "marketplace") as Marketplace,
      date: text(form, "date"),
      quantity: num(form, "quantity"),
      unitPrice: kopecks(form, "unitPrice"),
      expenses: {
        commission: optionalKopecks(form, "commission"),
        logistics: optionalKopecks(form, "logistics"),
        advertising: optionalKopecks(form, "advertising"),
      },
    }),
  );
}

export async function createReturn(form: FormData) {
  run("Возврат оформлен", () =>
    addReturn(getDb(), { saleId: num(form, "saleId"), date: text(form, "date"), quantity: num(form, "quantity") }),
  );
}

export async function createExpense(form: FormData) {
  run("Расход добавлен", () =>
    addExpense(getDb(), {
      productId: num(form, "productId"),
      marketplace: text(form, "marketplace") as Marketplace,
      date: text(form, "date"),
      type: text(form, "type") as ExpenseType,
      amount: kopecks(form, "amount"),
    }),
  );
}

export async function sync() {
  run("Данные маркетплейсов загружены", () => syncMarketplaces(getDb()));
}
