interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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
  return getSpeechCtor() !== null;
}

export function startVoiceCapture(callbacks: {
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) {
    callbacks.onError?.('Speech recognition is unavailable in this browser.');
    return null;
  }

  const recognition = new Ctor();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = navigator.language || 'en-US';

  recognition.onresult = (event) => {
    const parts: string[] = [];
    for (let i = 0; i < event.results.length; i += 1) {
      const item = event.results[i]?.[0]?.transcript;
      if (item) parts.push(item);
    }
    const transcript = parts.join(' ').trim();
    if (transcript) {
      callbacks.onTranscript(transcript);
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
