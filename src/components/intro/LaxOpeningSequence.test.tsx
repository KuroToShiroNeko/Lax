import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LaxOpeningSequence } from './LaxOpeningSequence';

describe('LaxOpeningSequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('progresses calmly through closed -> open -> exit and invokes onComplete', () => {
    const onComplete = vi.fn();
    render(<LaxOpeningSequence onComplete={onComplete} />);

    const stage = screen.getByRole('region', {
      name: 'Lax opening animation',
    });
    expect(stage).toHaveAttribute('data-phase', 'closed');
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(170);
    });
    expect(stage).toHaveAttribute('data-phase', 'open');

    act(() => {
      vi.advanceTimersByTime(820);
    });
    expect(stage).toHaveAttribute('data-phase', 'exit');

    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('supports instant skip via tap, Skip button, and Escape key without duplicate calls', () => {
    const onComplete = vi.fn();
    render(<LaxOpeningSequence onComplete={onComplete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(
      screen.getByRole('region', { name: 'Lax opening animation' }),
    ).toHaveAttribute('data-phase', 'exit');

    act(() => {
      vi.advanceTimersByTime(150);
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
      vi.advanceTimersByTime(2000);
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
    ).toHaveAttribute('data-phase', 'open');

    act(() => {
      vi.advanceTimersByTime(330);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
