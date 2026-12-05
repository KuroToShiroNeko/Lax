import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listeners, removeHandleSpy, startVoiceSpy, stopVoiceSpy } = vi.hoisted(
  () => ({
    listeners: new Map<string, (evt: Record<string, unknown>) => void>(),
    removeHandleSpy: vi.fn().mockResolvedValue(undefined),
    startVoiceSpy: vi.fn().mockResolvedValue(undefined),
    stopVoiceSpy: vi.fn().mockResolvedValue(undefined),
  }),
);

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
  }),
}));

import { startNativeVoiceDictation } from './laxNativeBridge';

describe('laxNativeBridge native voice listeners', () => {
  beforeEach(() => {
    listeners.clear();
    removeHandleSpy.mockClear();
    startVoiceSpy.mockClear();
    stopVoiceSpy.mockClear();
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
});
