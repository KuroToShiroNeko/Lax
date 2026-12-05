import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LaxOpeningSequence } from './LaxOpeningSequence';

describe('LaxOpeningSequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('progresses through emerge -> hero -> portal and invokes onComplete', () => {
    const onComplete = vi.fn();
    render(<LaxOpeningSequence onComplete={onComplete} />);

    const stage = screen.getByRole('region', {
      name: 'Lax opening animation',
    });
    expect(stage).toHaveAttribute('data-phase', 'emerge');
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(stage).toHaveAttribute('data-phase', 'hero');

    // Interactive 3D tilt responds cleanly to pointer coordinates
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 800,
      right: 400,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.pointerMove(stage, { clientX: 300, clientY: 200 });
    expect(stage.getAttribute('data-tilt')).not.toBe('0,0');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(stage).toHaveAttribute('data-phase', 'portal');

    act(() => {
      vi.advanceTimersByTime(550);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('supports instant skip via Skip button and Escape key without duplicate calls', () => {
    const onComplete = vi.fn();
    render(<LaxOpeningSequence onComplete={onComplete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(
      screen.getByRole('region', { name: 'Lax opening animation' }),
    ).toHaveAttribute('data-phase', 'portal');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('cleans up pending timers on unmount without firing onComplete', () => {
    const onComplete = vi.fn();
    const { unmount } = render(<LaxOpeningSequence onComplete={onComplete} />);
    unmount();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('respects prefers-reduced-motion: reduce with fast calm exit', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );

    const onComplete = vi.fn();
    render(<LaxOpeningSequence onComplete={onComplete} />);

    expect(
      screen.getByRole('region', { name: 'Lax opening animation' }),
    ).toHaveAttribute('data-phase', 'hero');

    act(() => {
      vi.advanceTimersByTime(360);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
