import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  AI_PROVIDER_PRESETS,
  askLaxAi,
  fetchAvailableModels,
  isAiConfigured,
  type AgentToolExecutionLog,
} from '../services/aiService';
import {
  splitSpeechChunks,
  stripMarkdownForSpeech,
} from '../services/contentCompilers';
import { createLaxDb } from '../db/laxDb';
import { createEmptyDatabase, migrateDatabase } from '../db/schema';
import { executeAgentToolCall } from '../services/aiTools';
import { HybridMarkdownEditor } from '../editor/HybridMarkdownEditor';
import type { IVaultStorageAdapter } from '../storage/adapter';
import type { AttachmentRecord } from '../types/lax';
import { parseMarkdownBlocks, serializeTableToMarkdown } from '../editor/blockParser';
import { extractInlineTags } from '../markdown/parsers';
import {
  buildWidgetSnapshot,
  stripMarkdownForWidget,
} from '../native/widgetBridge';
import { extractAttachmentTextWithAi } from '../utils/attachments';
import { NoteEditorModal } from '../components/modals/NoteEditorModal';
import { LaxDbProvider } from '../context/LaxDbContext';

describe('Beta Test Report Verification Suite (v1.2.0)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retains Gemini 1.5/2.0/2.5 production models when fetching live models and supports keyless custom LAN', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              displayName: 'Gemini 2.5 Flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.5-pro',
              displayName: 'Gemini 2.5 Pro',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.0-flash',
              displayName: 'Gemini 2.0 Flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/text-embedding-004',
              displayName: 'Embedding',
              supportedGenerationMethods: ['embedContent'],
            },
          ],
        }),
      }),
    );

    const models = await fetchAvailableModels({
      provider: 'gemini',
      endpoint: AI_PROVIDER_PRESETS.gemini.defaultEndpoint,
      apiKey: 'AIza-demo',
    });
    expect(models.map((m) => m.id)).toEqual([
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
    ]);

    expect(
      isAiConfigured({
        provider: 'custom',
        endpoint: 'http://192.168.1.50:1234/v1',
        apiKey: '',
        model: 'qwen2.5',
      }),
    ).toBe(true);
  });

  it('executes multi-step agentic tool calls and preserves multi-turn chat history', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: 'create_task',
                      args: { text: 'Review v1.2 APK', priority: 'high' },
                    },
                  },
                ],
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: 'Added your high-priority task.' }],
              },
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const dbApi = createLaxDb(window.localStorage, null);
    const logs: AgentToolExecutionLog[] = [];
    const reply = await askLaxAi({
      prompt: 'Add a high priority task to review the v1.2 APK',
      notes: [],
      config: {
        provider: 'gemini',
        endpoint: AI_PROVIDER_PRESETS.gemini.defaultEndpoint,
        apiKey: 'AIza-test',
        model: 'gemini-2.5-flash',
      },
      history: [{ role: 'user', content: 'Previous turn message' }],
      toolContext: {
        notes: dbApi.notesRepo.list(),
        getOrCreateDailyNote: (d) => dbApi.notesRepo.getOrCreateDailyNote(d),
        updateNote: (id, p) => dbApi.notesRepo.update(id, p),
        toggleTaskAtLine: (nid, idx, c) =>
          dbApi.notesRepo.toggleTaskAtLine(nid, idx, c),
      },
      actionsLog: logs,
    });

    expect(reply).toBe('Added your high-priority task.');
    expect(logs).toHaveLength(1);
    expect(logs[0].tool).toBe('create_task');
    const daily = dbApi.notesRepo.getOrCreateDailyNote();
    expect(daily.content).toContain('- [ ] Review v1.2 APK !high');

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      contents: Array<{ role: string; parts: Array<{ text?: string }> }>;
      tools?: unknown[];
    };
    expect(firstBody.contents).toHaveLength(2);
    expect(firstBody.contents[0].parts[0].text).toBe('Previous turn message');
    expect(firstBody.tools).toBeDefined();
  });

  it('sends multimodal image base64 bytes for AI OCR attachment indexing', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Invoice total $142.00' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const text = await extractAttachmentTextWithAi(
      {
        id: 'att-img',
        name: 'receipt.png',
        mimeType: 'image/png',
        size: 1200,
        dataBase64: 'data:image/png;base64,iVBORw0KGgo=',
        extractedText: 'receipt.png',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        provider: 'openai',
        endpoint: AI_PROVIDER_PRESETS.openai.defaultEndpoint,
        apiKey: 'sk-test',
        model: 'gpt-4.1-mini',
      },
    );

    expect(text).toContain('Invoice total $142.00');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      messages: Array<{ role: string; content: unknown }>;
    };
    const userMsg = body.messages[1];
    expect(Array.isArray(userMsg.content)).toBe(true);
    expect(JSON.stringify(userMsg.content)).toContain('data:image/png;base64,iVBORw0KGgo=');
  });

  it('restores embedded attachments into IndexedDB when disabling Vault Lock', async () => {
    let vaultBlob: string | null = null;
    const idbAttachments = new Map<string, AttachmentRecord>();

    const adapter: IVaultStorageAdapter = {
      name: 'memory-idb',
      loadVault: async () => vaultBlob,
      saveVault: async (p) => {
        vaultBlob = typeof p === 'string' ? p : JSON.stringify(p);
      },
      loadAttachments: async () => Array.from(idbAttachments.values()),
      saveAttachment: async (a) => {
        idbAttachments.set(a.id, a);
      },
      clearAttachments: async () => {
        idbAttachments.clear();
      },
    };

    const dbApi = createLaxDb(window.localStorage, adapter);
    dbApi.attachmentsRepo.add({
      id: 'att-99',
      name: 'scan.png',
      mimeType: 'image/png',
      size: 42,
      dataBase64: 'data:image/png;base64,AAAA',
      extractedText: 'scan.png',
    });
    await dbApi.flushPersistence();
    expect(idbAttachments.has('att-99')).toBe(true);

    await dbApi.vaultSecurity.enable('secret-pass-9', true);
    await dbApi.flushPersistence();
    expect(idbAttachments.size).toBe(0);

    await dbApi.vaultSecurity.disable();
    await dbApi.flushPersistence();
    expect(idbAttachments.has('att-99')).toBe(true);

    const hydrated = await dbApi.hydrateFromIndexedDb();
    expect(
      (hydrated.db.attachments ?? []).some((a) => a.id === 'att-99'),
    ).toBe(true);
  });

  it('prioritizes open tasks before completed history in widget snapshots and strips math/callouts/tables', () => {
    const tasks = [
      ...Array.from({ length: 55 }, (_, i) => ({
        id: `done-${i}`,
        noteId: 'n1',
        noteTitle: 'Backlog',
        lineIndex: i,
        rawLine: `- [x] Done ${i}`,
        text: `Done ${i}`,
        checked: true,
        dueDate: null,
        priority: null,
        completedAt: '2026-12-01',
        tags: [],
      })),
      {
        id: 'open-1',
        noteId: 'n1',
        noteTitle: 'Today',
        lineIndex: 55,
        rawLine: '- [ ] Critical open task',
        text: 'Critical open task',
        checked: false,
        dueDate: null,
        priority: 'high' as const,
        completedAt: null,
        tags: [],
      },
    ];

    const snap = buildWidgetSnapshot({
      notes: [],
      tasks,
      vaultLocked: false,
    });
    expect(snap.tasks).toHaveLength(50);
    expect(snap.tasks[0].text).toBe('Critical open task');
    expect(snap.tasks[0].checked).toBe(false);

    const preview = stripMarkdownForWidget(
      '> [!info] Callout Title\n$$E = mc^2$$\n| Col 1 | Col 2 |\n| --- | --- |\n| A | B |',
    );
    expect(preview).not.toContain('[!info]');
    expect(preview).not.toContain('$$');
    expect(preview).not.toContain('---');
  });

  it('escapes Markdown table pipes, excludes inline code tags, and chunks TTS speech cleanly', () => {
    const md = serializeTableToMarkdown(['Col | 1', 'Col 2'], [['a | b', 'ok']]);
    const blocks = parseMarkdownBlocks(md);
    expect(blocks[0].type).toBe('table');
    if (blocks[0].type === 'table') {
      expect(blocks[0].headers).toEqual(['Col | 1', 'Col 2']);
      expect(blocks[0].rows[0]).toEqual(['a | b', 'ok']);
    }

    expect(extractInlineTags('Run `#ignored` and #real-tag `x #also-ignored`')).toEqual([
      'real-tag',
    ]);

    const cleanSpeech = stripMarkdownForSpeech(
      '## [[Daily Note|Today]]\n**Bold** point. `code` here.',
    );
    expect(cleanSpeech).toContain('Today');
    expect(cleanSpeech).not.toContain('**');
    const chunks = splitSpeechChunks(
      'Sentence one is concise. '.repeat(20),
      120,
    );
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 120)).toBe(true);
  });

  it('prompts before discarding unsaved edits in NoteEditorModal', async () => {
    const onClose = vi.fn();
    await act(async () => {
      render(
        <LaxDbProvider>
          <NoteEditorModal
            open
            note={null}
            folders={[]}
            onClose={onClose}
            onSave={() => {}}
          />
        </LaxDbProvider>,
      );
      await Promise.resolve();
    });

    fireEvent.change(screen.getByPlaceholderText('Note title...'), {
      target: { value: 'Unsaved Draft' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard unsaved changes?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('migrates retired AI model IDs to production defaults and queues destructive AI proposals cleanly', () => {
    const legacyDb = createEmptyDatabase();
    legacyDb.profile.aiProvider = {
      provider: 'gemini',
      endpoint: AI_PROVIDER_PRESETS.gemini.defaultEndpoint,
      apiKey: 'AIza-demo',
      model: 'gemini-4-hydrogen',
    };
    const migrated = migrateDatabase(legacyDb);
    expect(migrated.profile.aiProvider?.model).toBe('gemini-2.5-flash');

    const dbApi = createLaxDb(window.localStorage, null);
    const created = dbApi.notesRepo.create({
      title: 'Protected Spec',
      content: 'Important architecture decisions',
    });
    const proposals: Array<{ tool: string; noteId: string }> = [];
    const logs: AgentToolExecutionLog[] = [];
    const result = executeAgentToolCall(
      'delete_note',
      { titleOrId: 'Protected Spec' },
      {
        notes: dbApi.notesRepo.list(),
        requireDestructiveConfirm: true,
        onPendingProposal: (p) => proposals.push(p),
        deleteNote: (id) => dbApi.notesRepo.delete(id),
      },
      logs,
    );

    expect(result.pendingConfirmation).toBe(true);
    expect(proposals).toHaveLength(1);
    expect(proposals[0].tool).toBe('delete_note');
    expect(dbApi.notesRepo.getById(created.id)).not.toBeNull();
  });

  it('falls back cleanly without tools when an OpenAI-compatible server rejects function declarations', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () => 'model does not support tools',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Fallback response ok' } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const dbApi = createLaxDb(window.localStorage, null);
    const reply = await askLaxAi({
      prompt: 'Summarize locally',
      notes: [],
      config: {
        provider: 'ollama',
        endpoint: AI_PROVIDER_PRESETS.ollama.defaultEndpoint,
        apiKey: '',
        model: 'llama3.3',
      },
      toolContext: { notes: dbApi.notesRepo.list() },
    });

    expect(reply).toBe('Fallback response ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('catches oversized attachments in HybridMarkdownEditor with an inline alert instead of crashing', async () => {
    render(
      <HybridMarkdownEditor
        value=""
        onChange={() => {}}
        allNotes={[]}
        attachments={[]}
        onAddAttachment={() => {
          throw new Error('Should not be called');
        }}
        onOpenWikilink={() => {}}
        onCreateWikilinkNote={() => {
          throw new Error('Unused');
        }}
      />,
    );

    const fileInput = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const hugeFile = {
      name: 'raw-4k.mp4',
      type: 'video/mp4',
      size: 20 * 1024 * 1024,
    };
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [hugeFile] } });
      await Promise.resolve();
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/exceeds the 15 MB/i);
  });
});
