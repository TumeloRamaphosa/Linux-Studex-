#!/usr/bin/env bash
# =============================================================================
# Adds the Studex software-factory sales pipeline to a DenchClaw workspace:
# a "deal" object shown as a kanban board by Stage, linked to DenchClaw's own
# company and people objects. Safe to run again; it never deletes anything.
#
# Usage: ./seed-pipeline.sh [WORKSPACE]   (default ~/.openclaw-dench/workspace)
# Needs: duckdb CLI (DenchClaw installs it; else: curl https://install.duckdb.org | sh)
# =============================================================================
set -euo pipefail
WS="${1:-$HOME/.openclaw-dench/workspace}"
DB="$WS/workspace.duckdb"
command -v duckdb >/dev/null || { echo "duckdb CLI not found"; exit 2; }
[ -f "$DB" ] || { echo "No DenchClaw database at $DB. Run 'npx denchclaw@latest bootstrap' first."; exit 1; }

STAGES='["Lead","Discovery Call","Demo","Deposit Paid","Build","Delivered","Follow-up"]'
COLORS='["#94a3b8","#3b82f6","#8b5cf6","#c9a84c","#f59e0b","#22c55e","#14b8a6"]'

duckdb "$DB" <<SQL
BEGIN TRANSACTION;
INSERT INTO objects (name, description, default_view)
VALUES ('deal', 'Studex software factory sales pipeline', 'kanban')
ON CONFLICT (name) DO NOTHING;

INSERT INTO fields (object_id, name, type, required, sort_order) VALUES
  ((SELECT id FROM objects WHERE name = 'deal'), 'Deal Name', 'text', true, 0),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Product', 'text', false, 4),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Value ZAR', 'number', false, 5),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Deposit ZAR', 'number', false, 6),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Next Step', 'text', false, 7),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Next Step Date', 'date', false, 8),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Owner Agent', 'text', false, 9),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Last Call', 'date', false, 10),
  ((SELECT id FROM objects WHERE name = 'deal'), 'Notes', 'richtext', false, 11)
ON CONFLICT (object_id, name) DO NOTHING;

INSERT INTO fields (object_id, name, type, enum_values, enum_colors, sort_order) VALUES
  ((SELECT id FROM objects WHERE name = 'deal'), 'Stage', 'enum', '$STAGES'::JSON, '$COLORS'::JSON, 1)
ON CONFLICT (object_id, name) DO NOTHING;

INSERT INTO fields (object_id, name, type, related_object_id, relationship_type, sort_order)
SELECT (SELECT id FROM objects WHERE name = 'deal'), 'Company', 'relation',
       (SELECT id FROM objects WHERE name = 'company'), 'many_to_one', 2
WHERE EXISTS (SELECT 1 FROM objects WHERE name = 'company')
ON CONFLICT (object_id, name) DO NOTHING;

INSERT INTO fields (object_id, name, type, related_object_id, relationship_type, sort_order)
SELECT (SELECT id FROM objects WHERE name = 'deal'), 'Contact', 'relation',
       (SELECT id FROM objects WHERE name = 'people'), 'many_to_one', 3
WHERE EXISTS (SELECT 1 FROM objects WHERE name = 'people')
ON CONFLICT (object_id, name) DO NOTHING;

CREATE OR REPLACE VIEW v_deal AS
PIVOT (
  SELECT e.id as entry_id, e.created_at, e.updated_at, f.name as field_name, ef.value
  FROM entries e
  JOIN entry_fields ef ON ef.entry_id = e.id
  JOIN fields f ON f.id = ef.field_id
  WHERE e.object_id = (SELECT id FROM objects WHERE name = 'deal') AND f.type != 'action'
) ON field_name IN ('Deal Name', 'Stage', 'Company', 'Contact', 'Product', 'Value ZAR', 'Deposit ZAR',
  'Next Step', 'Next Step Date', 'Owner Agent', 'Last Call', 'Notes') USING first(value);
COMMIT;
SQL

OBJ_ID=$(duckdb "$DB" -noheader -list "SELECT id FROM objects WHERE name = 'deal'")
COUNT=$(duckdb "$DB" -noheader -list "SELECT COUNT(*) FROM entries WHERE object_id = '$OBJ_ID'")
mkdir -p "$WS/deal"
cat > "$WS/deal/.object.yaml" <<YAML
id: "$OBJ_ID"
name: "deal"
description: "Studex software factory sales pipeline"
icon: "handshake"
default_view: "kanban"
entry_count: $COUNT
view_settings:
  kanbanField: "Stage"
fields:
  - name: "Deal Name"
    type: text
    required: true
  - name: "Stage"
    type: enum
    values: ["Lead", "Discovery Call", "Demo", "Deposit Paid", "Build", "Delivered", "Follow-up"]
  - name: "Company"
    type: relation
    related_object: company
    relationship_type: many_to_one
  - name: "Contact"
    type: relation
    related_object: people
    relationship_type: many_to_one
  - name: "Product"
    type: text
  - name: "Value ZAR"
    type: number
  - name: "Deposit ZAR"
    type: number
  - name: "Next Step"
    type: text
  - name: "Next Step Date"
    type: date
  - name: "Owner Agent"
    type: text
  - name: "Last Call"
    type: date
  - name: "Notes"
    type: richtext
YAML
duckdb "$DB" "SELECT COUNT(*) AS deals FROM v_deal"
echo "Pipeline ready: $WS/deal (kanban by Stage)"
