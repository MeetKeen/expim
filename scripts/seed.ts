import { getDb } from "../src/lib/db";
import { seed } from "../src/lib/seed";
import { ValidationError } from "../src/lib/validate";

try {
  seed(getDb());
  console.log("Database is ready: data/expim.db");
} catch (e) {
  // Bad marketplace data must not stop the app from starting.
  if (!(e instanceof ValidationError)) throw e;
  console.warn(`Marketplace data was not imported: ${e.message}`);
}
