-- Profit and loss by product and marketplace for a period.
-- Parameters: @from, @to (inclusive ISO dates).
SELECT p.id AS product_id,
       p.name AS product,
       l.marketplace,
       SUM(CASE WHEN l.metric = 'revenue' THEN l.amount_kopecks ELSE 0 END)     AS revenue,
       SUM(CASE WHEN l.metric = 'cogs' THEN l.amount_kopecks ELSE 0 END)        AS cogs,
       SUM(CASE WHEN l.metric = 'commission' THEN l.amount_kopecks ELSE 0 END)  AS commission,
       SUM(CASE WHEN l.metric = 'logistics' THEN l.amount_kopecks ELSE 0 END)   AS logistics,
       SUM(CASE WHEN l.metric = 'advertising' THEN l.amount_kopecks ELSE 0 END) AS advertising
FROM report_lines l
JOIN products p ON p.id = l.product_id
WHERE l.date BETWEEN @from AND @to
GROUP BY p.id, l.marketplace
ORDER BY p.name, l.marketplace;
