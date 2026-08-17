-- Optional: align price column with app behavior (empty = NULL, not 0)
ALTER TABLE courses ALTER COLUMN price DROP DEFAULT;
UPDATE courses SET price = NULL WHERE price = 0;
