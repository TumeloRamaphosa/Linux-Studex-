// Turns a library definition into an importable n8n export.
import { createHash } from 'node:crypto';

const uuid = (s) => {
  const h = createHash('sha1').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export function toExport(def) {
  const edges = def.edges || def.nodes.slice(1).map((n, i) => [def.nodes[i].name, n.name]);
  const depth = {};
  for (const n of def.nodes) depth[n.name] = 0;
  for (let pass = 0; pass < def.nodes.length; pass++) for (const [a, b] of edges) depth[b] = Math.max(depth[b], depth[a] + 1);
  const rowOf = {};
  const nodes = def.nodes.map((n) => {
    const col = depth[n.name];
    rowOf[col] = (rowOf[col] || 0) + 1;
    return { id: uuid(`${def.id}/${n.name}`), name: n.name, type: n.type, typeVersion: n.typeVersion, position: [240 + col * 240, 200 + (rowOf[col] - 1) * 180], parameters: n.parameters, ...(n.credentials ? { credentials: n.credentials } : {}) };
  });
  const connections = {};
  for (const [a, b] of edges) {
    connections[a] ||= { main: [[]] };
    connections[a].main[0].push({ node: b, type: 'main', index: 0 });
  }
  return {
    name: def.name,
    nodes,
    connections,
    active: false,
    settings: { executionOrder: 'v1', timezone: 'Africa/Johannesburg', saveManualExecutions: true },
    pinData: {},
    meta: { templateCredsSetupCompleted: false },
    tags: [{ name: 'studex-one' }, { name: def.departmentId }],
  };
}

