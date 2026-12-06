import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  listeners,
  removeHandleSpy,
  startVoiceSpy,
  stopVoiceSpy,
  speakTextSpy,
  stopSpeakingSpy,
} = vi.hoisted(() => ({
  listeners: new Map<string, (evt: Record<string, unknown>) => void>(),
  removeHandleSpy: vi.fn().mockResolvedValue(undefined),
  startVoiceSpy: vi.fn().mockResolvedValue(undefined),
  stopVoiceSpy: vi.fn().mockResolvedValue(undefined),
  speakTextSpy: vi.fn().mockResolvedValue(undefined),
  stopSpeakingSpy: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
  },
  registerPlugin: () => ({
    addListener: vi.fn(
      async (
        eventName: string,
        fn: (evt: Record<string, unknown>) => void,
      ) => {
        listeners.set(eventName, fn);
        return { remove: removeHandleSpy };
      },
    ),
    startVoiceDictation: startVoiceSpy,
    stopVoiceDictation: stopVoiceSpy,
    speakText: speakTextSpy,
    stopSpeaking: stopSpeakingSpy,
  }),
}));

import {
  startNativeTtsPlayback,
  startNativeVoiceDictation,
} from './laxNativeBridge';

describe('laxNativeBridge native voice listeners', () => {
  beforeEach(() => {
    listeners.clear();
    removeHandleSpy.mockClear();
    startVoiceSpy.mockClear();
    stopVoiceSpy.mockClear();
    speakTextSpy.mockClear();
    stopSpeakingSpy.mockClear();
  });

  it('forwards voicePartial live interim events and removes listeners on voiceError', async () => {
    const onPartial = vi.fn();
    const onTranscript = vi.fn();
    const onError = vi.fn();
    const onEnd = vi.fn();

    const stop = startNativeVoiceDictation({
      onPartial,
      onTranscript,
      onError,
      onEnd,
    });

    await vi.waitFor(() => {
      expect(startVoiceSpy).toHaveBeenCalledTimes(1);
    });

    listeners.get('voicePartial')?.({ text: 'hello wor' });
    expect(onPartial).toHaveBeenCalledWith('hello wor');

    listeners.get('voiceResult')?.({ text: 'hello world' });
    expect(onTranscript).toHaveBeenCalledWith('hello world');

    listeners.get('voiceError')?.({ message: 'No speech detected.' });
    expect(onError).toHaveBeenCalledWith('No speech detected.');
    expect(removeHandleSpy).toHaveBeenCalledTimes(4);

    // Late voiceEnd after voiceError cleanup should not re-trigger
    listeners.get('voiceEnd')?.({});
    expect(onEnd).not.toHaveBeenCalled();

    stop();
    expect(stopVoiceSpy).toHaveBeenCalledTimes(1);
  });

  it('plays and stops native Android TTS cleanly and notifies onEnd / onError', async () => {
    const onEnd = vi.fn();
    const onError = vi.fn();

    const stopTts = startNativeTtsPlayback('Hello Lax listener.', {
      onEnd,
      onError,
    });

    await vi.waitFor(() => {
      expect(speakTextSpy).toHaveBeenCalledWith({
        text: 'Hello Lax listener.',
        rate: 1,
      });
    });

    listeners.get('ttsEnd')?.({});
    expect(onEnd).toHaveBeenCalledTimes(1);

    stopTts();
    expect(stopSpeakingSpy).toHaveBeenCalledTimes(1);
  });
});
