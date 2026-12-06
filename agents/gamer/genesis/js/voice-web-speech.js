/** Browser Web Speech API implementation (speechSynthesis + SpeechRecognition). */
export function createWebSpeechAdapter(preferredVoiceName) {
  const SpeechRecognition =
    globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  function pickVoice() {
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return null;
    if (preferredVoiceName) {
      const named = voices.find((v) => v.name.includes(preferredVoiceName));
      if (named) return named;
    }
    return voices.find((v) => v.lang.startsWith("en")) || voices[0];
  }

  return {
    speak(text, opts) {
      if (!window.speechSynthesis) {
        opts?.onEnd?.();
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice();
      if (voice) u.voice = voice;
      u.rate = 0.95;
      u.pitch = 1;
      u.onend = () => opts?.onEnd?.();
      u.onerror = () => opts?.onEnd?.();
      window.speechSynthesis.speak(u);
    },
    listen(onFinal, onError) {
      if (!SpeechRecognition) {
        onError?.(new Error("Speech recognition not supported in this browser."));
        return () => {};
      }
      if (recognition) {
        try {
          recognition.stop();
        } catch {
          /* ignore */
        }
      }
      recognition = new SpeechRecognition();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      listening = true;
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) onFinal(transcript);
      };
      recognition.onerror = (ev) => {
        listening = false;
        onError?.(new Error(ev.error || "recognition-error"));
      };
      recognition.onend = () => {
        listening = false;
      };
      try {
        recognition.start();
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
      return () => {
        listening = false;
        try {
          recognition?.stop();
        } catch {
          /* ignore */
        }
      };
    },
    stopSpeaking() {
      window.speechSynthesis?.cancel();
    },
    stopListening() {
      listening = false;
      try {
        recognition?.stop();
      } catch {
        /* ignore */
      }
    },
    isListeningSupported: () => Boolean(SpeechRecognition),
    isSpeakingSupported: () => Boolean(window.speechSynthesis),
  };
}

if (typeof speechSynthesis !== "undefined") {
  speechSynthesis.onvoiceschanged = () => {};
}