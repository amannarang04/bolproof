/**
 * Browser speechSynthesis helper
 */
export function speak(text: string, lang: 'hi-IN' | 'en-IN' = 'hi-IN'): void {
  if (typeof window === 'undefined') return;
  if (!window.speechSynthesis) return;

  // Cancel any ongoing speech
  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 0.9;
  utter.pitch = 1.0;
  utter.volume = 1.0;

  // Try to pick a Hindi voice if available
  const voices = window.speechSynthesis.getVoices();
  const hindiVoice = voices.find(
    (v) => v.lang === lang || v.lang.startsWith('hi')
  );
  if (hindiVoice) utter.voice = hindiVoice;

  window.speechSynthesis.speak(utter);
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined') return;
  window.speechSynthesis?.cancel();
}
