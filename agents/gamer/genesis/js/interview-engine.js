import { CHAPTERS, chapterById, chapterIndex } from "./chapters.js";

function pickFollowUp(chapter, userText, askedFollowUpIds) {
  const lower = userText.toLowerCase();
  for (let i = 0; i < chapter.followUps.length; i += 1) {
    const fu = chapter.followUps[i];
    const id = `${chapter.id}-fu-${i}`;
    if (askedFollowUpIds.has(id)) continue;
    if (fu.keywords.some((k) => lower.includes(k))) {
      return { id, question: fu.question };
    }
  }
  return null;
}

export class InterviewEngine {
  constructor(session) {
    this.session = session;
    this.askedFollowUps = new Set();
  }

  get chapter() {
    return chapterById(this.session.currentChapterId);
  }

  jumpToChapter(id) {
    if (!CHAPTERS.some((c) => c.id === id)) return;
    this.session.currentChapterId = id;
    this.askedFollowUps.clear();
    return this.chapter.opener;
  }

  setPaused(paused) {
    this.session.paused = paused;
  }

  currentPrompt() {
    const last = [...this.session.turns].reverse().find((t) => t.role === "agent" && t.chapterId === this.session.currentChapterId);
    if (last) return last.text;
    return this.chapter.opener;
  }

  beginChapter() {
    return this.chapter.opener;
  }

  recordAgent(text) {
    this.session.turns.push({
      role: "agent",
      text,
      chapterId: this.session.currentChapterId,
      at: Date.now(),
    });
  }

  recordUser(text) {
    this.session.turns.push({
      role: "user",
      text,
      chapterId: this.session.currentChapterId,
      at: Date.now(),
    });
  }

  mergeChapterSnippet(text) {
    const id = this.session.currentChapterId;
    const prev = this.session.chapterSnippets[id] || "";
    this.session.chapterSnippets[id] = prev ? `${prev}\n\n${text}` : text;
  }

  /** @returns {{ agentText: string, advanced: boolean, chapterComplete: boolean }} */
  submitAnswer(userText) {
    if (this.session.paused) {
      return { agentText: "We are paused. Resume when you are ready to continue.", advanced: false, chapterComplete: false };
    }
    const trimmed = userText.trim();
    if (!trimmed) {
      return { agentText: "I did not catch that. Type or say a little more.", advanced: false, chapterComplete: false };
    }

    this.recordUser(trimmed);
    this.mergeChapterSnippet(trimmed);

    const chapter = this.chapter;
    const follow = pickFollowUp(chapter, trimmed, this.askedFollowUps);
    if (follow) {
      this.askedFollowUps.add(follow.id);
      this.recordAgent(follow.question);
      return { agentText: follow.question, advanced: false, chapterComplete: false };
    }

    const idx = chapterIndex(chapter.id);
    if (idx < CHAPTERS.length - 1) {
      const next = CHAPTERS[idx + 1];
      this.session.currentChapterId = next.id;
      this.askedFollowUps.clear();
      const line = `Thank you. Next chapter: ${next.title}. ${next.opener}`;
      this.recordAgent(line);
      return { agentText: line, advanced: true, chapterComplete: true };
    }

    const done =
      "We have reached the end of the discovery chapters. Open review to edit what the brain learned, then approve and export.";
    this.recordAgent(done);
    return { agentText: done, advanced: false, chapterComplete: true, interviewComplete: true };
  }
}