import {
  isNativeAndroid,
  startNativeVoiceDictation,
} from '../native/laxNativeBridge';

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceCaptureSupported(): boolean {
  return isNativeAndroid() || getSpeechCtor() !== null;
}

export function startVoiceCapture(callbacks: {
  onTranscript: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  if (isNativeAndroid()) {
    return startNativeVoiceDictation(callbacks);
  }

  const Ctor = getSpeechCtor();
  if (!Ctor) {
    callbacks.onError?.('Speech recognition is unavailable in this browser.');
    return null;
  }

  const recognition = new Ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = navigator.language || 'en-US';
  let emittedCount = 0;

  recognition.onresult = (event) => {
    const finalized: string[] = [];
    const interim: string[] = [];
    let advancing = true;
    for (let i = emittedCount; i < event.results.length; i += 1) {
      const result = event.results[i];
      const isFinal = result?.isFinal !== false;
      const item = result?.[0]?.transcript;
      if (!isFinal) {
        advancing = false;
        if (item?.trim()) interim.push(item.trim());
        continue;
      }
      if (advancing) {
        if (item?.trim()) finalized.push(item.trim());
        emittedCount = i + 1;
      }
    }
    if (finalized.length > 0) {
      callbacks.onTranscript(finalized.join(' '));
    }
    if (interim.length > 0) {
      callbacks.onPartial?.(interim.join(' '));
    }
  };

  recognition.onerror = (event) => {
    callbacks.onError?.(`Voice input error: ${event.error}`);
  };

  recognition.onend = () => {
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
  } catch (err) {
    callbacks.onError?.(
      err instanceof Error ? err.message : 'Unable to start voice capture.',
    );
    callbacks.onEnd?.();
    return () => {};
  }
  return () => {
    try {
      recognition.stop();
    } catch {
      // Ignore already stopped
    }
  };
}
