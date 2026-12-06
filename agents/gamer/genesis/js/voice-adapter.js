/**
 * Voice adapter contract — swap implementations for cloud TTS/STT or Hermes/OpenClaw later.
 * @typedef {object} VoiceAdapter
 * @property {(text: string, opts?: { onEnd?: () => void }) => void} speak
 * @property {(onFinal: (text: string) => void, onError?: (err: Error) => void) => () => void} listen
 * @property {() => void} stopSpeaking
 * @property {() => void} stopListening
 * @property {() => boolean} isListeningSupported
 * @property {() => boolean} isSpeakingSupported
 */

/** Stub for a future remote voice API (no network in Genesis v0). */
export function createRemoteVoiceAdapterStub() {
  return {
    speak(text, opts) {
      console.info("[VoiceAPI stub] speak:", text);
      opts?.onEnd?.();
    },
    listen() {
      console.info("[VoiceAPI stub] listen unavailable offline");
      return () => {};
    },
    stopSpeaking() {},
    stopListening() {},
    isListeningSupported: () => false,
    isSpeakingSupported: () => false,
  };
}