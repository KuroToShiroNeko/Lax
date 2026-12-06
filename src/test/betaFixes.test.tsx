import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  AI_PROVIDER_PRESETS,
  askLaxAi,
  detectApiKeyMismatch,
  fetchAvailableModels,
  isAiConfigured,
  selectBoundedNotesContext,
  testAiConnection,
  type AgentToolExecutionLog,
} from '../services/aiService';
import {
  splitSpeechChunks,
  stripMarkdownForSpeech,
} from '../services/contentCompilers';
import { createLaxDb } from '../db/laxDb';
import {
  LAX_DB_STORAGE_KEY,
  createEmptyDatabase,
  migrateDatabase,
} from '../db/schema';
import { executeAgentToolCall } from '../services/aiTools';
import { HybridMarkdownEditor } from '../editor/HybridMarkdownEditor';
import type { IVaultStorageAdapter } from '../storage/adapter';
import type { AttachmentRecord } from '../types/lax';
import { parseMarkdownBlocks, serializeTableToMarkdown } from '../editor/blockParser';
import {
  extractInlineTags,
  extractTasksFromNote,
  toggleTaskLineInContent,
} from '../markdown/parsers';
import {
  buildWidgetSnapshot,
  stripMarkdownForWidget,
} from '../native/widgetBridge';
import { normalizeOpenAiCompatibleBaseUrl } from '../services/aiProviders';
import { extractAttachmentTextWithAi } from '../utils/attachments';
import { NoteEditorModal } from '../components/modals/NoteEditorModal';
import { SettingsModal } from '../components/modals/SettingsModal';
import { QuickCaptureModal } from '../components/modals/QuickCaptureModal';
import { AppErrorBoundary } from '../components/common/AppErrorBoundary';
import { LaxDbProvider } from '../context/LaxDbContext';
import { parseSearchQuery, searchNotes } from '../search/searchEngine';
import { InlineMarkdown } from '../editor/components/InlineMarkdown';

describe('Beta Test Report Verification Suite (v1.2.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(LAX_DB_STORAGE_KEY);
  });

  it('retains latest Gemini production models while filtering deprecated ones and supports keyless custom LAN', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          models: [
            {
              name: 'models/gemini-4-hydrogen',
              displayName: 'Gemini 4 Hydrogen',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-neon',
              displayName: 'Gemini 4 Neon',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-carbon',
              displayName: 'Gemini 4 Carbon',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.5-flash',
              displayName: 'Gemini 2.5 Flash (Deprecated)',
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
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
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
      model: 'gemini-2.5-flash',
    };
    const migrated = migrateDatabase(legacyDb);
    expect(migrated.profile.aiProvider?.model).toBe('gemini-4-hydrogen');

    const legacyGrok = createEmptyDatabase();
    legacyGrok.profile.aiProvider = {
      provider: 'grok',
      endpoint: AI_PROVIDER_PRESETS.grok.defaultEndpoint,
      apiKey: 'xai-demo',
      model: 'grok-3-mini',
    };
    expect(migrateDatabase(legacyGrok).profile.aiProvider?.model).toBe('grok-4.3');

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

  it('omits tools on the final agentic step so round 5 synthesizes a final text answer', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(String((init as RequestInit).body));
      const callNum = fetchMock.mock.calls.length;
      if (callNum <= 4) {
        expect(body.tools).toBeDefined();
        return {
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: `call-${callNum}`,
                      type: 'function',
                      function: {
                        name: 'search_notes',
                        arguments: JSON.stringify({ query: 'roadmap' }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      // On step 5 (round === MAX_TOOL_ROUNDS = 4), tools must be omitted
      expect(body.tools).toBeUndefined();
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Synthesized final answer after 4 tool rounds.' } }],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const dbApi = createLaxDb(window.localStorage, null);

    const reply = await askLaxAi({
      prompt: 'Analyze roadmap thoroughly',
      notes: [],
      config: {
        provider: 'openai',
        endpoint: AI_PROVIDER_PRESETS.openai.defaultEndpoint,
        apiKey: 'sk-test',
        model: 'gpt-4.1-mini',
      },
      toolContext: { notes: dbApi.notesRepo.list() },
    });

    expect(reply).toBe('Synthesized final answer after 4 tool rounds.');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('disambiguates toggle_task by optional noteTitleOrId parameter', () => {
    const toggleSpy = vi.fn().mockImplementation((id: string) => ({
      id,
      title: 'Target',
      content: '- [x] Review PR',
      category: '',
      folderId: null,
      pinned: false,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }));

    const res = executeAgentToolCall(
      'toggle_task',
      { taskText: 'Review PR', completed: true, noteTitleOrId: 'Backend Sprint' },
      {
        notes: [
          {
            id: 'n1',
            title: 'Frontend Sprint',
            content: '- [ ] Review PR',
            category: '',
            folderId: null,
            pinned: false,
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
          },
          {
            id: 'n2',
            title: 'Backend Sprint',
            content: '+ [ ] Review PR',
            category: '',
            folderId: null,
            pinned: false,
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
          },
        ],
        toggleTaskAtLine: toggleSpy,
      },
      [],
    );

    expect(res).toMatchObject({ ok: true, noteTitle: 'Backend Sprint', completed: true });
    expect(toggleSpy).toHaveBeenCalledWith('n2', 0, true);
  });

  it('rejects custom provider with blank model and normalizes Ollama base URLs lacking /v1', () => {
    expect(
      isAiConfigured({
        provider: 'custom',
        endpoint: 'http://192.168.1.50:1234/v1',
        apiKey: '',
        model: '',
      }),
    ).toBe(false);

    expect(
      normalizeOpenAiCompatibleBaseUrl('http://localhost:11434', 'ollama'),
    ).toBe('http://localhost:11434/v1');
    expect(
      normalizeOpenAiCompatibleBaseUrl('http://localhost:11434/v1/', 'ollama'),
    ).toBe('http://localhost:11434/v1');
    expect(
      normalizeOpenAiCompatibleBaseUrl('http://192.168.1.50:11434', 'custom'),
    ).toBe('http://192.168.1.50:11434/v1');
  });

  it('includes note properties and attachment extractedText in AI context builder', () => {
    const attachment: AttachmentRecord = {
      id: 'att-ocr',
      name: 'invoice.png',
      mimeType: 'image/png',
      size: 1200,
      dataBase64: 'data:image/png;base64,AA==',
      extractedText: 'Total Due: $420 from Acme Cloud',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };
    const { formattedContext } = selectBoundedNotesContext({
      prompt: 'Acme invoice status',
      notes: [
        {
          id: 'n-prop',
          title: 'Vendor Invoice',
          content: 'Attached receipt:\n![[att:att-ocr|invoice.png]]',
          category: 'finance',
          folderId: null,
          pinned: false,
          properties: { Status: 'Pending', Tags: ['billing'] },
          createdAt: '2026-01-01',
          updatedAt: '2026-01-01',
        },
      ],
      attachments: [attachment],
    });

    expect(formattedContext).toContain('Properties: Status=Pending; Tags=billing');
    expect(formattedContext).toContain('[Attachment: invoice.png] Total Due: $420 from Acme Cloud');
  });

  it('renders QuickCaptureModal voice error only once and surfaces AppErrorBoundary E2EE warning', async () => {
    // QuickCapture voice error (initialMode='voice' when SpeechRecognition.start throws) should render once, not twice
    class FailingSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = 'en-US';
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        throw new Error('Microphone permission denied.');
      }
      stop() {}
    }
    vi.stubGlobal('SpeechRecognition', FailingSpeechRecognition);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    const qc = render(
      <LaxDbProvider>
        <QuickCaptureModal open initialMode="voice" onClose={() => {}} />
      </LaxDbProvider>,
    );
    const errNode = await screen.findByText(/Microphone permission denied\./i);
    expect(errNode).toBeInTheDocument();
    expect(screen.getAllByText(/Microphone permission denied\./i)).toHaveLength(1);
    qc.unmount();

    // E2EE envelope warning on crash boundary
    window.localStorage.setItem(
      LAX_DB_STORAGE_KEY,
      JSON.stringify({ v: 1, alg: 'AES-256-GCM', iv: 'abc', data: 'xyz' }),
    );
    const Boom = () => {
      throw new Error('Render crash test');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );

    expect(screen.getByText(/AES-256-GCM encryption is active/i)).toBeInTheDocument();
  });

  it('unescapes \\| in widget previews and parses + [ ] tasks consistently', () => {
    expect(stripMarkdownForWidget('| Col A | a \\| b |\n| --- | --- |')).toContain('a | b');
    expect(stripMarkdownForWidget('| Col A | a \\| b |\n| --- | --- |')).not.toContain('\\ ·');

    const note = {
      id: 'n-plus',
      title: 'Plus Checklist',
      content: '+ [ ] Buy milk !high\n- [x] Done item',
      category: '',
      folderId: null,
      pinned: false,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };
    const tasks = extractTasksFromNote(note);
    expect(tasks).toHaveLength(2);
    expect(tasks[0].text).toBe('Buy milk');

    const toggled = toggleTaskLineInContent(note.content, 0, true, '2026-12-06');
    expect(toggled).toContain('+ [x] Buy milk !high @done(2026-12-06)');

    const blocks = parseMarkdownBlocks(note.content);
    expect(blocks[0].type).toBe('checklist');
  });

  it('persists attachments into adapter on importJson restore and preserves them across PIN-only lock/unlock', async () => {
    const attStore = new Map<string, AttachmentRecord>();
    let storedVault: string | null = null;
    const mockAdapter: IVaultStorageAdapter = {
      name: 'memory-idb',
      loadVault: async () => storedVault,
      saveVault: async (p) => {
        storedVault = typeof p === 'string' ? p : JSON.stringify(p);
      },
      loadAttachments: async () => Array.from(attStore.values()),
      saveAttachment: async (att) => {
        attStore.set(att.id, att);
      },
      deleteAttachment: async (id) => {
        attStore.delete(id);
      },
      clearAttachments: async () => {
        attStore.clear();
      },
      clearAll: async () => {
        attStore.clear();
        storedVault = null;
      },
    };

    const dbApi = createLaxDb(window.localStorage, mockAdapter);
    const staleAtt = dbApi.attachmentsRepo.add({
      name: 'stale.txt',
      mimeType: 'text/plain',
      size: 5,
      dataBase64: 'aGVsbG8=',
    });
    await dbApi.flushPersistence();
    expect(attStore.has(staleAtt.id)).toBe(true);

    const backupDb = createEmptyDatabase();
    const importedAtt: AttachmentRecord = {
      id: 'att-imported-1',
      name: 'diagram.png',
      mimeType: 'image/png',
      size: 120,
      dataBase64: 'data:image/png;base64,AA==',
      extractedText: 'arch diagram',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
    };
    backupDb.attachments = [importedAtt];
    dbApi.importJson(JSON.stringify(backupDb), false);
    await dbApi.flushPersistence();

    // Restart simulation: hydrateFromIndexedDb should find ONLY importedAtt
    const restarted = createLaxDb(window.localStorage, mockAdapter);
    const hydrated = await restarted.hydrateFromIndexedDb();
    expect(hydrated.db.attachments?.map((a) => a.id)).toEqual(['att-imported-1']);

    // PIN-only Vault Lock (encryptAtRest: false) must preserve attachments after lock() + unlock()
    await restarted.vaultSecurity.enable('pin-1234', false);
    await restarted.flushPersistence();
    restarted.vaultSecurity.lock();
    const unlocked = await restarted.vaultSecurity.unlock('pin-1234');
    expect(unlocked).toBe(true);
    expect(restarted.attachmentsRepo.list().map((a) => a.id)).toEqual([
      'att-imported-1',
    ]);
  });

  it('supports quoted multi-word in:folder search, unique ULID proposal IDs, clean chat actionsLog, and safe currency $...$ rendering', () => {
    const parsed = parseSearchQuery('in:"Work Notes" roadmap');
    expect(parsed.folder).toBe('work notes');
    expect(parsed.textTerms).toEqual(['roadmap']);

    const hits = searchNotes({
      notes: [
        {
          id: 'nw-1',
          title: 'Q1 Spec',
          content: 'Product roadmap details',
          category: '',
          folderId: 'f-work',
          pinned: false,
          createdAt: '2026-12-06',
          updatedAt: '2026-12-06',
        },
      ],
      folders: [
        {
          id: 'f-work',
          name: 'Work Notes',
          createdAt: '2026-12-06',
          updatedAt: '2026-12-06',
        },
      ],
      rawQuery: 'in:"Work Notes" roadmap',
    });
    expect(hits).toHaveLength(1);

    // Distinct proposal IDs in the same millisecond
    const dbApi = createLaxDb(window.localStorage, null);
    const note = dbApi.notesRepo.create({ title: 'Target', content: 'Body' });
    const ids: string[] = [];
    executeAgentToolCall(
      'delete_note',
      { titleOrId: note.id },
      {
        notes: dbApi.notesRepo.list(),
        requireDestructiveConfirm: true,
        onPendingProposal: (p) => ids.push(p.id),
        deleteNote: (id) => dbApi.notesRepo.delete(id),
      },
      [],
    );
    executeAgentToolCall(
      'delete_note',
      { titleOrId: note.id },
      {
        notes: dbApi.notesRepo.list(),
        requireDestructiveConfirm: true,
        onPendingProposal: (p) => ids.push(p.id),
        deleteNote: (id) => dbApi.notesRepo.delete(id),
      },
      [],
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);

    // Separate actionsLog from ChatMessageRecord.content
    const msg = dbApi.chatRepo.append({
      role: 'assistant',
      content: 'Clean assistant answer.',
      actionsLog: [{ tool: 'create_task', summary: 'Added task "Ship" to Daily' }],
    });
    expect(msg.content).toBe('Clean assistant answer.');
    expect(msg.content).not.toContain('Actions executed');
    expect(msg.actionsLog).toHaveLength(1);

    // Inline currency vs math
    const { container } = render(
      <InlineMarkdown
        text={'Budget $10 to $20, $10-$20, and \\$5 plus $x + y$'}
        attachments={[]}
        onOpenWikilink={() => {}}
      />,
    );
    expect(container.querySelectorAll('.katex')).toHaveLength(1);
    expect(container.textContent).toContain('Budget $10 to $20, $10-$20, and $5 plus');
  });

  it('cleans JSON API errors, detects cross-provider key mismatches, tests AI connection, and isolates provider keys in Settings', async () => {
    expect(detectApiKeyMismatch('gsk_abc123', 'grok')?.suggestedTemplateId).toBe(
      'groq',
    );
    expect(detectApiKeyMismatch('AIzaSy123', 'openai')?.suggestedProvider).toBe(
      'gemini',
    );
    expect(detectApiKeyMismatch('xai-123', 'grok')).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () =>
          JSON.stringify({
            code: 'invalid-argument',
            error: 'Incorrect API key provided.',
          }),
      }),
    );

    await expect(
      testAiConnection({
        provider: 'grok',
        endpoint: AI_PROVIDER_PRESETS.grok.defaultEndpoint,
        apiKey: 'wrong-key',
        model: 'grok-4.7',
      }),
    ).rejects.toThrow('Grok (xAI) request failed (400): Incorrect API key provided.');

    const fetchOk = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'OK' } }] }),
    });
    vi.stubGlobal('fetch', fetchOk);
    const okRes = await testAiConnection({
      provider: 'grok',
      endpoint: AI_PROVIDER_PRESETS.grok.defaultEndpoint,
      apiKey: 'xai-valid',
      model: 'grok-4.7',
    });
    expect(okRes.ok).toBe(true);

    // Switching providers in SettingsModal must not leak old provider's key into the new provider
    render(
      <LaxDbProvider>
        <SettingsModal open onClose={() => {}} />
      </LaxDbProvider>,
    );
    const keyInput = screen.getByLabelText('AI API key') as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: 'sk-openai-123' } });
    expect(keyInput.value).toBe('sk-openai-123');

    fireEvent.click(screen.getByRole('radio', { name: 'Grok' }));
    expect((screen.getByLabelText('AI API key') as HTMLInputElement).value).toBe('');
  });
});
