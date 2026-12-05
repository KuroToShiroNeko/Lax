import React, { useMemo, useState } from 'react';
import { Calendar, Check, Flag, Plus } from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { WindowedList } from '../components/common/WindowedList';
import type { ParsedTaskItem, TaskPriority } from '../markdown/parsers';
import type { NoteRecord } from '../types/lax';

interface TasksViewProps {
  onOpenNote: (note: NoteRecord) => void;
}

type TaskFilter = 'all' | 'open' | 'done' | 'high';

export function TasksView({ onOpenNote }: TasksViewProps) {
  const {
    activeNotes,
    allTasks,
    getOrCreateDailyNote,
    updateNote,
    toggleTaskAtLine,
    updateTaskMetadataAtLine,
  } = useLaxDb();

  const [filter, setFilter] = useState<TaskFilter>('open');
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>(null);
  const [editingMetaTaskId, setEditingMetaTaskId] = useState<string | null>(
    null,
  );

  const filteredTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (filter === 'open') return !t.checked;
      if (filter === 'done') return t.checked;
      if (filter === 'high') return !t.checked && t.priority === 'high';
      return true;
    });
  }, [allTasks, filter]);

  const openCount = useMemo(
    () => allTasks.filter((t) => !t.checked).length,
    [allTasks],
  );
  const doneCount = allTasks.length - openCount;

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskText.trim();
    if (!trimmed) return;
    const daily = getOrCreateDailyNote();
    const metaSuffix = [
      newTaskDue ? `@due(${newTaskDue})` : '',
      newTaskPriority ? `!${newTaskPriority}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const line = `- [ ] ${trimmed}${metaSuffix ? ` ${metaSuffix}` : ''}`;
    const nextContent = daily.content.trimEnd()
      ? `${daily.content.trimEnd()}\n${line}`
      : line;
    updateNote(daily.id, { content: nextContent });
    setNewTaskText('');
    setNewTaskDue('');
    setNewTaskPriority(null);
  };

  const handleToggle = (task: ParsedTaskItem) => {
    toggleTaskAtLine(task.noteId, task.lineIndex, !task.checked);
  };

  const openSourceNote = (noteId: string) => {
    const found = activeNotes.find((n) => n.id === noteId);
    if (found) onOpenNote(found);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Tasks</h1>
          <p className="text-[11px] text-zinc-500">
            {openCount} open · {doneCount} completed across all notes
          </p>
        </div>
      </div>

      <form
        onSubmit={handleAddTask}
        className="glass-folder rounded-[24px] p-3.5 mb-4 space-y-2.5"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newTaskText}
            onChange={(e) => setNewTaskText(e.target.value)}
            placeholder="Add task to today's note..."
            className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none px-1"
          />
          <button
            type="submit"
            disabled={!newTaskText.trim()}
            aria-label="Add task"
            className="w-8 h-8 nav-pill-orange rounded-full flex items-center justify-center text-black disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="date"
            value={newTaskDue}
            onChange={(e) => setNewTaskDue(e.target.value)}
            aria-label="Task due date"
            className="glass-pill rounded-full px-3 py-1 text-[10px] text-zinc-300 bg-zinc-950 focus:outline-none"
          />
          {(['high', 'med', 'low'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() =>
                setNewTaskPriority((cur) => (cur === p ? null : p))
              }
              className={`px-2.5 py-1 rounded-full text-[10px] border capitalize ${
                newTaskPriority === p
                  ? 'nav-pill-purple text-white border-transparent'
                  : 'glass-pill text-zinc-400'
              }`}
            >
              !{p}
            </button>
          ))}
        </div>
      </form>

      <div className="flex gap-2 mb-4 overflow-x-auto hide-scrollbar shrink-0">
        {(
          [
            { id: 'open', label: `Open (${openCount})` },
            { id: 'done', label: `Done (${doneCount})` },
            { id: 'high', label: 'High Priority' },
            { id: 'all', label: 'All' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs border ${
              filter === tab.id
                ? 'bg-white text-black font-semibold border-transparent'
                : 'glass-pill text-zinc-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32">
        {filteredTasks.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">No tasks here</p>
            <p className="text-xs text-zinc-500">
              Write <code className="text-[#FF8C69]">- [ ] Task</code> inside
              any note or add one above.
            </p>
          </div>
        ) : (
          <WindowedList
            items={filteredTasks}
            keyExtractor={(task) => task.id}
            className="space-y-2.5"
            renderItem={(task) => {
              const showMeta = editingMetaTaskId === task.id;
              return (
                <div className="glass-pill rounded-[22px] p-4 space-y-2">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      aria-label={
                        task.checked
                          ? `Mark "${task.text}" incomplete`
                          : `Complete "${task.text}"`
                      }
                      onClick={() => handleToggle(task)}
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        task.checked
                          ? 'bg-[#FF6B4A] border-[#FF6B4A] text-black'
                          : 'border-white/30 bg-white/5'
                      }`}
                    >
                      {task.checked && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-xs leading-relaxed ${
                          task.checked
                            ? 'line-through text-zinc-500'
                            : 'text-white'
                        }`}
                      >
                        {task.text}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap mt-1.5">
                        <button
                          type="button"
                          onClick={() => openSourceNote(task.noteId)}
                          className="text-[10px] text-[#A78BFA] hover:underline truncate max-w-[160px]"
                        >
                          [[{task.noteTitle}]]
                        </button>
                        {task.dueDate && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                            <Calendar className="w-3 h-3" />
                            {task.dueDate}
                          </span>
                        )}
                        {task.priority && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] uppercase font-semibold ${
                              task.priority === 'high'
                                ? 'text-red-400'
                                : task.priority === 'med'
                                  ? 'text-amber-300'
                                  : 'text-zinc-400'
                            }`}
                          >
                            <Flag className="w-2.5 h-2.5" />
                            {task.priority}
                          </span>
                        )}
                        {task.completedAt && (
                          <span className="text-[10px] text-emerald-400">
                            Done {task.completedAt}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingMetaTaskId(showMeta ? null : task.id)
                          }
                          className="text-[10px] text-zinc-500 hover:text-white ml-auto"
                        >
                          {showMeta ? 'Hide' : 'Schedule'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {showMeta && (
                    <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-white/10">
                      <input
                        type="date"
                        value={task.dueDate ?? ''}
                        onChange={(e) =>
                          updateTaskMetadataAtLine(
                            task.noteId,
                            task.lineIndex,
                            { dueDate: e.target.value || null },
                          )
                        }
                        className="glass-pill rounded-full px-3 py-1 text-[10px] text-zinc-200 bg-zinc-950"
                      />
                      {(['high', 'med', 'low', null] as const).map((prio) => (
                        <button
                          key={prio ?? 'none'}
                          type="button"
                          onClick={() =>
                            updateTaskMetadataAtLine(
                              task.noteId,
                              task.lineIndex,
                              { priority: prio },
                            )
                          }
                          className={`px-2.5 py-1 rounded-full text-[10px] border capitalize ${
                            task.priority === prio
                              ? 'bg-white text-black font-semibold border-transparent'
                              : 'glass-pill text-zinc-300'
                          }`}
                        >
                          {prio ?? 'No priority'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
        )}
      </div>
    </div>
  );
}
