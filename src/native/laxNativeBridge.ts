import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface LaxNativePlugin {
  shareExportFile(options: {
    filename: string;
    dataBase64: string;
    mimeType: string;
  }): Promise<{ shared: boolean; filename: string }>;
  minimizeApp(): Promise<void>;
  startVoiceDictation(): Promise<void>;
  stopVoiceDictation(): Promise<void>;
  speakText(options: { text: string; rate?: number }): Promise<void>;
  stopSpeaking(): Promise<void>;
  addListener(
    eventName: 'hardwareBackPressed',
    listenerFunc: () => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'voicePartial' | 'voiceResult',
    listenerFunc: (event: { text?: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'voiceError' | 'ttsError',
    listenerFunc: (event: { message?: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'voiceEnd' | 'ttsEnd',
    listenerFunc: () => void,
  ): Promise<PluginListenerHandle>;
}

const LaxNative = registerPlugin<LaxNativePlugin>('LaxNative');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

export async function shareNativeFile(params: {
  filename: string;
  dataBase64: string;
  mimeType: string;
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  await LaxNative.shareExportFile(params);
  return true;
}

export async function minimizeLaxApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LaxNative.minimizeApp();
  } catch {
    // Ignore on non-native targets
  }
}

export function subscribeHardwareBackPressed(handler: () => void): () => void {
  if (!isNativeAndroid()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  void LaxNative.addListener('hardwareBackPressed', handler).then((h) => {
    if (cancelled) void h.remove();
    else handle = h;
  });
  return () => {
    cancelled = true;
    if (handle) void handle.remove();
  };
}

export function startNativeVoiceDictation(callbacks: {
  onTranscript: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): () => void {
  const handles: PluginListenerHandle[] = [];
  let stopped = false;

  const cleanup = () => {
    stopped = true;
    for (const h of handles) {
      void h.remove();
    }
    handles.length = 0;
  };

  void Promise.all([
    LaxNative.addListener('voicePartial', (evt) => {
      if (!stopped && evt?.text?.trim()) {
        callbacks.onPartial?.(evt.text.trim());
      }
    }),
    LaxNative.addListener('voiceResult', (evt) => {
      if (!stopped && evt?.text?.trim()) {
        callbacks.onTranscript(evt.text.trim());
      }
    }),
    LaxNative.addListener('voiceError', (evt) => {
      if (!stopped) {
        const message = evt?.message || 'Voice dictation failed.';
        cleanup();
        callbacks.onError?.(message);
      }
    }),
    LaxNative.addListener('voiceEnd', () => {
      if (!stopped) {
        cleanup();
        callbacks.onEnd?.();
      }
    }),
  ]).then((registered) => {
    if (stopped) {
      for (const h of registered) void h.remove();
      return;
    }
    handles.push(...registered);
    void LaxNative.startVoiceDictation().catch((err) => {
      if (stopped) return;
      cleanup();
      callbacks.onError?.(
        err instanceof Error ? err.message : 'Unable to start native voice input.',
      );
      callbacks.onEnd?.();
    });
  });

  return () => {
    cleanup();
    void LaxNative.stopVoiceDictation().catch(() => undefined);
  };
}

export function startNativeTtsPlayback(
  text: string,
  callbacks: {
    rate?: number;
    onEnd?: () => void;
    onError?: (message: string) => void;
  } = {},
): () => void {
  const handles: PluginListenerHandle[] = [];
  let stopped = false;

  const cleanup = () => {
    stopped = true;
    for (const h of handles) {
      void h.remove();
    }
    handles.length = 0;
  };

  void Promise.all([
    LaxNative.addListener('ttsEnd', () => {
      if (!stopped) {
        cleanup();
        callbacks.onEnd?.();
      }
    }),
    LaxNative.addListener('ttsError', (evt) => {
      if (!stopped) {
        const message = evt?.message || 'Speech synthesis failed.';
        cleanup();
        callbacks.onError?.(message);
      }
    }),
  ]).then((registered) => {
    if (stopped) {
      for (const h of registered) void h.remove();
      return;
    }
    handles.push(...registered);
    void LaxNative.speakText({ text, rate: callbacks.rate ?? 1 }).catch((err) => {
      if (stopped) return;
      cleanup();
      callbacks.onError?.(
        err instanceof Error ? err.message : 'Unable to start speech playback.',
      );
    });
  });

  return () => {
    cleanup();
    void LaxNative.stopSpeaking().catch(() => undefined);
  };
}
