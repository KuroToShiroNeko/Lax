import { useCallback, useRef, useState } from 'react';

const COALESCE_WINDOW_MS = 350;
const MAX_HISTORY = 80;

export function useEditorHistory(
  value: string,
  onChange: (next: string) => void,
) {
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const lastCommitTimeRef = useRef<number>(0);

  const commit = useCallback(
    (nextValue: string, coalesce = false) => {
      if (nextValue === value) return;
      const now = Date.now();
      const withinBurst =
        coalesce &&
        now - lastCommitTimeRef.current < COALESCE_WINDOW_MS &&
        undoStack.length > 0;

      if (!withinBurst) {
        setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), value]);
      }
      lastCommitTimeRef.current = now;
      setRedoStack([]);
      onChange(nextValue);
    },
    [value, onChange, undoStack.length],
  );

  const undo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, value]);
    lastCommitTimeRef.current = 0;
    onChange(previous);
  }, [undoStack, value, onChange]);

  const redo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, value]);
    lastCommitTimeRef.current = 0;
    onChange(next);
  }, [redoStack, value, onChange]);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    commit,
    undo,
    redo,
  };
}
