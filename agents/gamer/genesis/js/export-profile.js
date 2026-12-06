import { CHAPTERS } from "./chapters.js";

function yamlEscape(s) {
  return String(s).replace(/"/g, '\\"');
}

export function buildMarkdownProfile(session, soul) {
  const lines = [];
  lines.push("---");
  lines.push(`title: "Company brain profile"`);
  lines.push(`company: "${yamlEscape(session.companySlug)}"`);
  lines.push(`chamber: "First Brain — Genesis"`);
  lines.push(`synthetic_demo: true`);
  lines.push(`agent: "${yamlEscape(soul.agentName)}"`);
  lines.push(`exported: "${new Date().toISOString()}"`);
  lines.push(`tags: [company-brain, genesis, synthetic-demo]`);
  lines.push("---");
  lines.push("");
  lines.push("# Company intelligence profile");
  lines.push("");
  lines.push(
    "> **Synthetic demo notice:** This export may include answers from a Genesis chamber session. Demo chambers (e.g. RoboNoir Coffee) use fictional labels only.",
  );
  lines.push("");

  for (const ch of CHAPTERS) {
    lines.push(`## ${ch.title}`);
    lines.push("");
    const snippet = session.chapterSnippets[ch.id];
    if (snippet && !session.struck[ch.id]) {
      lines.push(snippet);
    } else if (session.struck[ch.id]) {
      lines.push("_[Struck from approved profile]_");
    } else {
      lines.push("_No captured answer for this chapter._");
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function buildGraphJson(session) {
  const nodes = CHAPTERS.map((ch, i) => ({
    id: ch.id,
    label: ch.title,
    index: i,
    snippet: session.struck[ch.id] ? null : session.chapterSnippets[ch.id] || null,
    struck: Boolean(session.struck[ch.id]),
  })).filter((n) => n.snippet);

  const edges = [];
  for (let i = 1; i < nodes.length; i += 1) {
    edges.push({ from: nodes[i - 1].id, to: nodes[i].id, kind: "chapter-flow" });
  }
  const answerNodes = session.turns
    .filter((t) => t.role === "user" && t.chapterId)
    .map((t, idx) => ({
      id: `answer-${idx}`,
      label: t.text.slice(0, 80),
      chapterId: t.chapterId,
    }));
  for (const a of answerNodes) {
    edges.push({ from: a.chapterId, to: a.id, kind: "answer" });
  }

  return {
    version: 1,
    synthetic_demo: true,
    company: session.companySlug,
    exportedAt: new Date().toISOString(),
    nodes: [...nodes, ...answerNodes],
    edges,
  };
}

export function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}