-- Money is stored as integer kopecks, dates as ISO 'YYYY-MM-DD' strings.

-- Internal product card: the single identity shared by all modules.
CREATE TABLE IF NOT EXISTS products (
  id   INTEGER PRIMARY KEY,
  sku  TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

-- Maps marketplace identifiers to the internal product.
CREATE TABLE IF NOT EXISTS marketplace_listings (
  id           INTEGER PRIMARY KEY,
  product_id   INTEGER NOT NULL REFERENCES products(id),
  marketplace  TEXT NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
  external_sku TEXT NOT NULL,
  UNIQUE (marketplace, external_sku)
);

-- Untouched marketplace responses, kept for audit and re-processing.
CREATE TABLE IF NOT EXISTS raw_events (
  id          INTEGER PRIMARY KEY,
  marketplace TEXT NOT NULL,
  external_id TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('sale', 'return', 'charge')),
  payload     TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (marketplace, kind, external_id)
);

CREATE TABLE IF NOT EXISTS purchases (
  id                INTEGER PRIMARY KEY,
  product_id        INTEGER NOT NULL REFERENCES products(id),
  date              TEXT NOT NULL,
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost_kopecks INTEGER NOT NULL CHECK (unit_cost_kopecks >= 0),
  external_id       TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS sales (
  id                 INTEGER PRIMARY KEY,
  product_id         INTEGER NOT NULL REFERENCES products(id),
  marketplace        TEXT NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
  date               TEXT NOT NULL,
  quantity           INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_kopecks INTEGER NOT NULL CHECK (unit_price_kopecks >= 0),
  external_id        TEXT, -- NULL for manual entries
  UNIQUE (marketplace, external_id)
);

CREATE TABLE IF NOT EXISTS returns (
  id          INTEGER PRIMARY KEY,
  sale_id     INTEGER NOT NULL REFERENCES sales(id),
  marketplace TEXT NOT NULL,
  date        TEXT NOT NULL,
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  external_id TEXT,
  UNIQUE (marketplace, external_id)
);

-- Marketplace charges. New charge types only need a new `type` value.
CREATE TABLE IF NOT EXISTS financial_operations (
  id             INTEGER PRIMARY KEY,
  sale_id        INTEGER REFERENCES sales(id),
  product_id     INTEGER NOT NULL REFERENCES products(id),
  marketplace    TEXT NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
  date           TEXT NOT NULL,
  type           TEXT NOT NULL CHECK (type IN ('commission', 'logistics', 'advertising')),
  amount_kopecks INTEGER NOT NULL,
  external_id    TEXT,
  UNIQUE (marketplace, external_id)
);

-- Derived data: rebuilt by the FIFO engine, never edited by hand.
CREATE TABLE IF NOT EXISTS stock_lots (
  id                INTEGER PRIMARY KEY,
  product_id        INTEGER NOT NULL REFERENCES products(id),
  purchase_id       INTEGER REFERENCES purchases(id),
  return_id         INTEGER REFERENCES returns(id),
  date              TEXT NOT NULL,
  quantity          INTEGER NOT NULL,
  remaining         INTEGER NOT NULL,
  unit_cost_kopecks INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS fifo_consumptions (
  id                INTEGER PRIMARY KEY,
  sale_id           INTEGER NOT NULL REFERENCES sales(id),
  lot_id            INTEGER NOT NULL REFERENCES stock_lots(id),
  quantity          INTEGER NOT NULL,
  unit_cost_kopecks INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS idx_consumptions_sale ON fifo_consumptions(sale_id);
CREATE INDEX IF NOT EXISTS idx_lots_product ON stock_lots(product_id);

-- Every money movement behind the reports. Totals and drill-down both read
-- this view, so a figure always equals the sum of its detail rows.
CREATE VIEW IF NOT EXISTS report_lines AS
SELECT s.date, s.product_id, s.marketplace, 'revenue' AS metric,
       s.quantity * s.unit_price_kopecks AS amount_kopecks, s.id AS sale_id,
       'Продажа №' || s.id || ': ' || s.quantity || ' шт.' AS detail,
       s.quantity AS quantity, s.unit_price_kopecks AS unit_kopecks
FROM sales s
UNION ALL
SELECT r.date, s.product_id, s.marketplace, 'revenue',
       -r.quantity * s.unit_price_kopecks, s.id,
       'Возврат по продаже №' || s.id || ': ' || r.quantity || ' шт.',
       r.quantity, s.unit_price_kopecks
FROM returns r JOIN sales s ON s.id = r.sale_id
UNION ALL
SELECT s.date, s.product_id, s.marketplace, 'cogs',
       c.quantity * c.unit_cost_kopecks, s.id,
       'Продажа №' || s.id || ': ' || c.quantity || ' шт. из партии от ' || l.date,
       c.quantity, c.unit_cost_kopecks
FROM fifo_consumptions c
JOIN sales s ON s.id = c.sale_id
JOIN stock_lots l ON l.id = c.lot_id
UNION ALL
SELECT r.date, s.product_id, s.marketplace, 'cogs',
       -l.quantity * l.unit_cost_kopecks, s.id,
       'Возврат по продаже №' || s.id || ': ' || l.quantity || ' шт. обратно на склад',
       l.quantity, l.unit_cost_kopecks
FROM stock_lots l
JOIN returns r ON r.id = l.return_id
JOIN sales s ON s.id = r.sale_id
UNION ALL
SELECT f.date, f.product_id, f.marketplace, f.type, f.amount_kopecks, f.sale_id,
       CASE WHEN f.sale_id IS NULL THEN 'Расход площадки' ELSE 'Расход по продаже №' || f.sale_id END,
       NULL, NULL
FROM financial_operations f;
