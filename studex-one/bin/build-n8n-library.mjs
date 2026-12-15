#!/usr/bin/env node
// Builds importable n8n exports (n8n/workflows/*.json) and n8n/library.json from n8n/definitions.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { library } from '../n8n/definitions.mjs';
import { ROOT } from '../lib/sources.js';
import { toExport } from '../lib/n8n.js';

const dir = path.join(ROOT, 'n8n', 'workflows');
mkdirSync(dir, { recursive: true });
const index = [];
for (const def of library) {
  const file = `n8n/workflows/${def.id}.json`;
  writeFileSync(path.join(ROOT, file), JSON.stringify(toExport(def), null, 2) + '\n');
  index.push({ id: def.id, name: def.name, departmentId: def.departmentId, file, trigger: def.trigger, gates: def.gates, reuses: def.reuses, provenance: { kind: 'derived', source: 'studex-one/n8n/definitions.mjs' } });
}
writeFileSync(path.join(ROOT, 'n8n', 'library.json'), JSON.stringify({ generatedFrom: 'n8n/definitions.mjs', workflows: index }, null, 2) + '\n');
console.log(`Built ${index.length} workflows into n8n/workflows/`);
