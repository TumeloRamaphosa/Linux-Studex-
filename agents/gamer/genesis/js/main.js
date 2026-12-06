import { CHAPTERS, chapterIndex } from "./chapters.js";
import { BrainChamber } from "./chamber.js";
import { InterviewEngine } from "./interview-engine.js";
import { loadSoul } from "./soul.js";
import { loadSession, saveSession, defaultSession, clearSession } from "./storage.js";
import { createWebSpeechAdapter } from "./voice-web-speech.js";
import { buildGraphJson, buildMarkdownProfile, downloadFile } from "./export-profile.js";

const DEFAULT_SLUG = "robonoir-demo";

function companySlugFromUrl() {
  const p = new URLSearchParams(window.location.search);
  return p.get("company") || DEFAULT_SLUG;
}

const els = {
  canvas: document.getElementById("chamber-canvas"),
  entry: document.getElementById("entry-gate"),
  enterBtn: document.getElementById("btn-enter"),
  consent: document.getElementById("consent-record"),
  hud: document.getElementById("hud"),
  agentLine: document.getElementById("agent-line"),
  userInput: document.getElementById("user-input"),
  sendBtn: document.getElementById("btn-send"),
  micBtn: document.getElementById("btn-mic"),
  pauseBtn: document.getElementById("btn-pause"),
  chapters: document.getElementById("chapter-list"),
  snippets: document.getElementById("snippet-panels"),
  review: document.getElementById("review-panel"),
  reviewList: document.getElementById("review-list"),
  openReview: document.getElementById("btn-review"),
  approve: document.getElementById("btn-approve"),
  exportMd: document.getElementById("btn-export-md"),
  exportJson: document.getElementById("btn-export-json"),
  clearData: document.getElementById("btn-clear"),
  companyTag: document.getElementById("company-tag"),
  touchPad: document.getElementById("touch-pad"),
};

let soul;
let session;
let engine;
let voice;
let chamber;
let stopListen = null;
let entryPhase = true;

async function init() {
  const slug = companySlugFromUrl();
  soul = await loadSoul(slug);
  session = loadSession(slug) || defaultSession(slug, soul);
  session.companySlug = slug;
  engine = new InterviewEngine(session);
  voice = createWebSpeechAdapter();

  els.companyTag.textContent = `${soul.companyLabel} · slug: ${slug} (synthetic demo)`;
  els.consent.checked = session.consentRecording;

  chamber = new BrainChamber(els.canvas);
  chamber.start();

  renderChapters();
  renderSnippets();
  syncBrainGraph();

  els.enterBtn.addEventListener("click", onEnter);
  els.consent.addEventListener("change", () => {
    session.consentRecording = els.consent.checked;
    persist();
  });
  els.sendBtn.addEventListener("click", () => submitTyped());
  els.userInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitTyped();
  });
  els.micBtn.addEventListener("click", toggleMic);
  els.pauseBtn.addEventListener("click", togglePause);
  els.openReview.addEventListener("click", openReview);
  els.approve.addEventListener("click", onApprove);
  els.exportMd.addEventListener("click", () => exportProfile("md"));
  els.exportJson.addEventListener("click", () => exportProfile("json"));
  els.clearData.addEventListener("click", onClear);

  if (els.touchPad) bindTouch(els.touchPad);

  if (!voice.isListeningSupported()) {
    els.micBtn.disabled = true;
    els.micBtn.title = "Speech recognition unavailable — use typing";
  }

  document.getElementById("btn-skip-entry")?.addEventListener("click", () => {
    entryPhase = false;
    chamber.wakeBrain();
    chamber.setLightsProgress(1);
    els.entry.classList.add("hidden");
    els.hud.classList.remove("hidden");
    speakGreeting();
  });
}

function persist() {
  saveSession(session.companySlug, session, session.consentRecording);
}

function onEnter() {
  if (!session.consentRecording) {
    const ok = window.confirm(
      "Recording consent is off. Answers will not be saved to localStorage. Continue anyway for this session?",
    );
    if (!ok) return;
  }
  chamber.requestPointerLock();
  document.addEventListener(
    "pointerlockchange",
    () => {
      if (chamber.isLocked() && entryPhase) {
        entryPhase = false;
        els.entry.classList.add("hidden");
        els.hud.classList.remove("hidden");
        animateEntry();
      }
    },
    { once: false },
  );
}

function animateEntry() {
  let p = 0;
  const step = () => {
    p += 0.008;
    chamber.setLightsProgress(p);
    if (p < 1) requestAnimationFrame(step);
    else speakGreeting();
  };
  step();
}

function speakGreeting() {
  const text = soul.greeting;
  setAgentLine(text);
  engine.recordAgent(text);
  persist();
  voice.speak(text, {
    onEnd: () => {
      const opener = engine.beginChapter();
      setAgentLine(opener);
      engine.recordAgent(opener);
      persist();
      voice.speak(opener);
    },
  });
}

function setAgentLine(text) {
  els.agentLine.textContent = text;
}

function renderChapters() {
  els.chapters.innerHTML = "";
  CHAPTERS.forEach((ch) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chapter-btn" + (session.currentChapterId === ch.id ? " is-active" : "");
    const done = Boolean(session.chapterSnippets[ch.id]);
    btn.textContent = done ? `✓ ${ch.title}` : ch.title;
    btn.addEventListener("click", () => {
      const line = engine.jumpToChapter(ch.id);
      renderChapters();
      setAgentLine(line);
      engine.recordAgent(line);
      persist();
      voice.speak(line);
    });
    els.chapters.appendChild(btn);
  });
}

function renderSnippets() {
  els.snippets.innerHTML = "";
  CHAPTERS.forEach((ch) => {
    const snip = session.chapterSnippets[ch.id];
    if (!snip) return;
    const panel = document.createElement("aside");
    panel.className = "snippet-panel";
    panel.innerHTML = `<strong>${ch.title}</strong><p>${escapeHtml(snip.slice(0, 220))}${snip.length > 220 ? "…" : ""}</p>`;
    els.snippets.appendChild(panel);
  });
}

function syncBrainGraph() {
  CHAPTERS.forEach((ch, index) => {
    if (session.chapterSnippets[ch.id]) {
      chamber.addChapterNode({ id: ch.id, title: ch.title, index });
    }
  });
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function submitTyped() {
  const text = els.userInput.value;
  els.userInput.value = "";
  handleAnswer(text);
}

function handleAnswer(text) {
  const result = engine.submitAnswer(text);
  setAgentLine(result.agentText);
  renderChapters();
  renderSnippets();
  syncBrainGraph();
  const idx = chapterIndex(session.currentChapterId);
  chamber.addChapterNode({
    id: session.currentChapterId,
    title: CHAPTERS[idx]?.title || session.currentChapterId,
    index: idx,
  });
  persist();
  if (Object.keys(session.chapterSnippets).length >= 1) {
    els.openReview.classList.remove("hidden");
  }
  voice.speak(result.agentText, {
    onEnd: () => {
      if (result.interviewComplete) els.openReview.classList.remove("hidden");
    },
  });
}

function toggleMic() {
  if (stopListen) {
    stopListen();
    stopListen = null;
    els.micBtn.classList.remove("is-live");
    voice.stopListening();
    return;
  }
  stopListen = voice.listen(
    (transcript) => {
      els.userInput.value = transcript;
      stopListen?.();
      stopListen = null;
      els.micBtn.classList.remove("is-live");
      handleAnswer(transcript);
    },
    () => {
      els.micBtn.classList.remove("is-live");
    },
  );
  els.micBtn.classList.add("is-live");
}

function togglePause() {
  engine.setPaused(!session.paused);
  session.paused = !session.paused;
  els.pauseBtn.textContent = session.paused ? "Resume" : "Pause";
  if (session.paused) voice.stopSpeaking();
  persist();
}

function openReview() {
  els.review.classList.remove("hidden");
  els.reviewList.innerHTML = "";
  CHAPTERS.forEach((ch) => {
    const li = document.createElement("li");
    const ta = document.createElement("textarea");
    ta.value = session.chapterSnippets[ch.id] || "";
    ta.rows = 3;
    ta.addEventListener("change", () => {
      session.chapterSnippets[ch.id] = ta.value.trim();
      persist();
      renderSnippets();
      syncBrainGraph();
    });
    const strike = document.createElement("label");
    strike.className = "strike";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean(session.struck[ch.id]);
    cb.addEventListener("change", () => {
      session.struck[ch.id] = cb.checked;
      persist();
    });
    strike.append(cb, " Strike from export");
    li.innerHTML = `<h4>${ch.title}</h4>`;
    li.append(ta, strike);
    els.reviewList.append(li);
  });
}

function onApprove() {
  session.approved = true;
  persist();
  els.approve.textContent = "Approved ✓";
  setAgentLine("Profile approved. Export Markdown for Obsidian and JSON for Graphify when you are ready.");
  voice.speak("Profile approved. You can download the Markdown and graph files now.");
}

function exportProfile(kind) {
  if (!session.approved) {
    window.alert("Approve the profile in review before exporting.");
    return;
  }
  const base = `genesis-${session.companySlug}-${Date.now()}`;
  if (kind === "md") {
    downloadFile(`${base}.md`, buildMarkdownProfile(session, soul), "text/markdown");
  } else {
    downloadFile(`${base}-graph.json`, JSON.stringify(buildGraphJson(session), null, 2), "application/json");
  }
}

function onClear() {
  if (!window.confirm("Clear saved answers for this company slug from localStorage?")) return;
  clearSession(session.companySlug);
  window.location.reload();
}

function bindTouch(pad) {
  let touchId = null;
  let origin = { x: 0, y: 0 };
  pad.addEventListener(
    "touchstart",
    (e) => {
      const t = e.changedTouches[0];
      touchId = t.identifier;
      origin = { x: t.clientX, y: t.clientY };
    },
    { passive: true },
  );
  pad.addEventListener(
    "touchmove",
    (e) => {
      const t = [...e.changedTouches].find((x) => x.identifier === touchId);
      if (!t || !chamber) return;
      const dx = (t.clientX - origin.x) * 0.004;
      const dy = (t.clientY - origin.y) * 0.004;
      chamber.controls.getObject().rotation.y -= dx;
      chamber.camera.rotation.x = Math.max(-1.2, Math.min(1.2, chamber.camera.rotation.x - dy));
      origin = { x: t.clientX, y: t.clientY };
    },
    { passive: true },
  );
}

init().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<p class="fatal">Failed to load chamber: ${escapeHtml(String(err.message))}</p>`;
});