const KEY = "genesis-brain-v1";

export function storageKey(companySlug) {
  return `${KEY}:${companySlug}`;
}

export function loadSession(companySlug) {
  try {
    const raw = localStorage.getItem(storageKey(companySlug));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveSession(companySlug, data, consentRecording) {
  if (!consentRecording) return;
  localStorage.setItem(
    storageKey(companySlug),
    JSON.stringify({ ...data, savedAt: new Date().toISOString() }),
  );
}

export function clearSession(companySlug) {
  localStorage.removeItem(storageKey(companySlug));
}

export function defaultSession(companySlug, soul) {
  return {
    companySlug,
    syntheticDemo: true,
    agentName: soul.agentName,
    companyLabel: soul.companyLabel,
    consentRecording: false,
    paused: false,
    currentChapterId: "identity",
    turns: [],
    chapterSnippets: {},
    struck: {},
    approved: false,
  };
}