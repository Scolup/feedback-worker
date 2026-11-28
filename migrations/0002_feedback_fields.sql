ALTER TABLE feedback ADD COLUMN category TEXT CHECK (category IN ('bug', 'idee', 'autre'));
ALTER TABLE feedback ADD COLUMN scolup_version TEXT;
ALTER TABLE feedback ADD COLUMN user_agent TEXT;

-- The app appended two metadata lines after a blank line. Use the final
-- separator so a similar line inside a multiline message stays intact.
WITH RECURSIVE
  separator(value) AS (VALUES (char(10, 10) || 'version ')),
  prefixed AS (
    SELECT id,
           CASE substr(text, 1, instr(text, ' - ') - 1)
             WHEN 'Bug' THEN 'bug'
             WHEN 'Idée' THEN 'idee'
             WHEN 'Autre' THEN 'autre'
           END AS category,
           substr(text, instr(text, ' - ') + 3) AS body
    FROM feedback
    WHERE text GLOB 'Bug - *' OR text GLOB 'Idée - *' OR text GLOB 'Autre - *'
  ),
  footers(id, category, body, tail) AS (
    SELECT id, category, body, body FROM prefixed
    UNION ALL
    SELECT id, category, body, substr(tail, instr(tail, value) + length(value))
    FROM footers, separator
    WHERE instr(tail, value) > 0
  ),
  fields AS (
    SELECT id, category,
           substr(body, 1, length(body) - length(tail) - length(value)) AS message,
           trim(substr(tail, 1, instr(tail, char(10)) - 1)) AS version,
           trim(substr(tail, instr(tail, char(10)) + 1)) AS agent
    FROM footers, separator
    WHERE length(body) > length(tail) + length(value)
      AND instr(tail, value) = 0
      AND instr(tail, char(10)) > 0
  )
UPDATE feedback
SET category = fields.category,
    text = fields.message,
    scolup_version = fields.version,
    user_agent = fields.agent
FROM fields
WHERE feedback.id = fields.id
  AND trim(fields.message, char(9, 10, 13, 32)) <> ''
  AND fields.version <> '' AND instr(fields.version, char(13)) = 0
  AND fields.agent <> '' AND instr(fields.agent, char(13)) = 0 AND instr(fields.agent, char(10)) = 0;
