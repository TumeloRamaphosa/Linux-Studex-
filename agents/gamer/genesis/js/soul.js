/** Parse chamber SOUL.md (simple # Heading / body blocks). */
export async function loadSoul(companySlug) {
  const path = `companies/${companySlug}/SOUL.md`;
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load SOUL.md for ${companySlug}`);
  const text = await res.text();
  return parseSoulMarkdown(text, companySlug);
}

export function parseSoulMarkdown(text, companySlug) {
  const blocks = {};
  let current = null;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const h = line.match(/^#\s+(.+)$/);
    if (h) {
      current = h[1].trim().toLowerCase();
      blocks[current] = [];
      continue;
    }
    if (current) blocks[current].push(line);
  }
  const join = (key) => (blocks[key] || []).join("\n").trim();
  return {
    companySlug,
    agentName: join("agent name") || "Synapse",
    companyLabel: join("company chamber (synthetic demo only)") || join("company"),
    tone: join("tone"),
    greeting: join("greeting"),
    rules: join("rules")
      .split(/\n/)
      .map((l) => l.replace(/^-\s*/, "").trim())
      .filter(Boolean),
    raw: text,
  };
}