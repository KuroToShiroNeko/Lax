import { useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HybridMarkdownEditor } from './HybridMarkdownEditor';
import { InlineMarkdown, isSafeHref } from './components/InlineMarkdown';

function ControlledEditorWrapper({
  initialValue,
  onFlushCapture,
}: {
  initialValue: string;
  onFlushCapture: (val: string) => void;
}) {
  const [val, setVal] = useState(initialValue);
  const flushRef = useRef<(() => string) | null>(null);

  return (
    <div>
      <HybridMarkdownEditor
        value={val}
        onChange={setVal}
        allNotes={[]}
        knownTags={[]}
        attachments={[]}
        onAddAttachment={vi.fn()}
        onOpenWikilink={vi.fn()}
        onCreateWikilinkNote={vi.fn()}
        flushPendingRef={flushRef}
      />
      <button
        type="button"
        onClick={() => {
          const next = flushRef.current ? flushRef.current() : val;
          onFlushCapture(next);
        }}
      >
        Trigger Save Flush
      </button>
    </div>
  );
}

describe('HybridMarkdownEditor & InlineMarkdown security', () => {
  it('flushes active block edits via flushPendingRef before Save without losing typing', () => {
    const onFlushCapture = vi.fn();
    render(
      <ControlledEditorWrapper
        initialValue="Initial line content"
        onFlushCapture={onFlushCapture}
      />,
    );

    fireEvent.click(screen.getByText('Initial line content'));
    const activeInput = screen.getByDisplayValue('Initial line content');
    fireEvent.change(activeInput, {
      target: { value: 'Edited without blur' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Save Flush' }));
    expect(onFlushCapture).toHaveBeenCalledWith('Edited without blur');
  });

  it('allows safe URLs and strips unsafe javascript: or data: protocols from Markdown links', () => {
    expect(isSafeHref('https://lax.app/docs')).toBe(true);
    expect(isSafeHref('mailto:hello@example.com')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);

    const { container } = render(
      <InlineMarkdown
        text="Safe [Docs](https://lax.app) and unsafe [ClickMe](javascript:alert(1))"
        attachments={[]}
        onOpenWikilink={vi.fn()}
      />,
    );

    const safeLink = screen.getByRole('link', { name: 'Docs' });
    expect(safeLink).toHaveAttribute('href', 'https://lax.app');
    expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.queryByRole('link', { name: 'ClickMe' })).not.toBeInTheDocument();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
  });
});
