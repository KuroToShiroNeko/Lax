import { useCallback, useEffect, useRef, useState } from 'react';
import { LaxDbProvider, useLaxDb } from './context/LaxDbContext';
import { useAppEnvironment } from './hooks/useAppEnvironment';
import { MobileShell } from './components/layout/MobileShell';
import { FloatingTabBar } from './components/layout/FloatingTabBar';
import { HomeView } from './views/HomeView';
import { NotesView } from './views/NotesView';
import { FoldersView } from './views/FoldersView';
import { AiView } from './views/AiView';
import { PodcastView } from './views/PodcastView';
import { DiscoverView } from './views/DiscoverView';
import { TasksView } from './views/TasksView';
import { DatabaseView } from './views/DatabaseView';
import { NoteEditorModal } from './components/modals/NoteEditorModal';
import { FolderModal } from './components/modals/FolderModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { NotificationsModal } from './components/modals/NotificationsModal';
import { QuickCaptureModal } from './components/modals/QuickCaptureModal';
import { CommandPaletteModal } from './components/modals/CommandPaletteModal';
import { KnowledgeGraphModal } from './components/graph/KnowledgeGraphModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { VaultLockScreen } from './components/modals/VaultLockScreen';
import { LaxOpeningSequence } from './components/intro/LaxOpeningSequence';
import { downloadUint8Array } from './utils/download';
import { getLocalIsoDate } from './utils/time';
import {
  consumeWidgetLaunchAction,
  subscribeWidgetEvents,
  type WidgetLaunchAction,
} from './native/widgetBridge';
import {
  minimizeLaxApp,
  subscribeHardwareBackPressed,
} from './native/laxNativeBridge';

const INTRO_SESSION_KEY = 'lax.intro.played.v1';
import type {
  FolderRecord,
  NavTab,
  NotePropertyType,
  NotePropertyValue,
  NoteRecord,
  ThemeMode,
} from './types/lax';

type SubView = 'none' | 'folders' | 'podcast';

function LaxWorkspace() {
  const {
    db,
    activeFolders,
    activeNotes,
    vaultLocked,
    persistenceError,
    clearPersistenceError,
    unlockVault,
    updateProfile,
    createFolder,
    renameFolder,
    getOrCreateDailyNote,
    createNote,
    updateNote,
    deleteNote,
    exportZipBytes,
  } = useLaxDb();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [subView, setSubView] = useState<SubView>('none');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [discoverTagFilter, setDiscoverTagFilter] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteRecord | null>(null);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderRecord | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [quickCaptureMode, setQuickCaptureMode] = useState<
    'note' | 'voice' | 'task'
  >('note');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const pendingWidgetActionRef = useRef<WidgetLaunchAction | null>(null);
  const editorRequestCloseRef = useRef<(() => void) | null>(null);
  const [introActive, setIntroActive] = useState<boolean>(() => {
    if (db.profile.startupAnimation === false) return false;
    try {
      return window.sessionStorage?.getItem(INTRO_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [workspaceSettling, setWorkspaceSettling] = useState(false);

  const handleIntroComplete = useCallback(() => {
    setIntroActive(false);
    setWorkspaceSettling(true);
    try {
      window.sessionStorage?.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore storage errors in restricted contexts
    }
  }, []);

  const openCreateNote = useCallback(() => {
    setEditingNote(null);
    setEditorOpen(true);
  }, []);

  const openEditNote = useCallback((note: NoteRecord) => {
    setEditingNote(note);
    setEditorOpen(true);
  }, []);

  const openDailyNote = useCallback(() => {
    const daily = getOrCreateDailyNote();
    setEditingNote(daily);
    setEditorOpen(true);
  }, [getOrCreateDailyNote]);

  const executeWidgetAction = useCallback(
    (action: WidgetLaunchAction) => {
      setIntroActive(false);
      if (vaultLocked) {
        pendingWidgetActionRef.current = action;
        return;
      }
      pendingWidgetActionRef.current = null;
      if (action.route === 'quick_capture') {
        setQuickCaptureMode(action.captureMode ?? 'note');
        setQuickCaptureOpen(true);
        return;
      }
      if (action.route === 'tasks') {
        setSubView('none');
        setActiveTab('tasks');
        return;
      }
      if (action.route === 'daily') {
        openDailyNote();
        return;
      }
      if (action.route === 'note' && action.noteId) {
        const target = activeNotes.find((n) => n.id === action.noteId);
        if (target) {
          openEditNote(target);
        } else {
          openDailyNote();
        }
      }
    },
    [activeNotes, openDailyNote, openEditNote, vaultLocked],
  );

  useEffect(() => {
    let mounted = true;
    void consumeWidgetLaunchAction().then((action) => {
      if (mounted && action) {
        executeWidgetAction(action);
      }
    });
    const unsubscribe = subscribeWidgetEvents({
      onLaunchAction: (action) => executeWidgetAction(action),
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [executeWidgetAction]);

  useEffect(() => {
    if (!vaultLocked && pendingWidgetActionRef.current) {
      const action = pendingWidgetActionRef.current;
      pendingWidgetActionRef.current = null;
      executeWidgetAction(action);
    }
  }, [vaultLocked, executeWidgetAction]);

  const openNoteByTitle = useCallback(
    (targetTitle: string) => {
      const existing = activeNotes.find(
        (n) =>
          n.title.trim().toLowerCase() === targetTitle.trim().toLowerCase() ||
          n.id === targetTitle,
      );
      if (existing) {
        setEditingNote(existing);
        setEditorOpen(true);
        return;
      }
      const created = createNote({
        title: targetTitle,
        content: `# ${targetTitle}\n\n`,
      });
      setEditingNote(created);
      setEditorOpen(true);
    },
    [activeNotes, createNote],
  );

  useAppEnvironment({
    theme: db.profile.theme,
    fontSize: db.profile.fontSize,
    fontFamily: db.profile.fontFamily,
    vaultLocked,
    onToggleCommandPalette: () => setCommandPaletteOpen((v) => !v),
    onOpenQuickCapture: () => setQuickCaptureOpen(true),
    onOpenDailyNote: openDailyNote,
    onToggleShortcuts: () => setShortcutsOpen((v) => !v),
    onEscapeTopModal: () => {
      if (commandPaletteOpen) setCommandPaletteOpen(false);
      else if (shortcutsOpen) setShortcutsOpen(false);
      else if (quickCaptureOpen) setQuickCaptureOpen(false);
      else if (folderModalOpen) setFolderModalOpen(false);
      else if (notificationsOpen) setNotificationsOpen(false);
      else if (settingsOpen) setSettingsOpen(false);
      else if (graphOpen) setGraphOpen(false);
      else if (editorOpen) {
        if (editorRequestCloseRef.current) editorRequestCloseRef.current();
        else setEditorOpen(false);
      }
    },
  });

  const backActionRef = useRef<() => void>(() => {});
  backActionRef.current = () => {
    if (commandPaletteOpen) setCommandPaletteOpen(false);
    else if (shortcutsOpen) setShortcutsOpen(false);
    else if (quickCaptureOpen) setQuickCaptureOpen(false);
    else if (folderModalOpen) setFolderModalOpen(false);
    else if (notificationsOpen) setNotificationsOpen(false);
    else if (settingsOpen) setSettingsOpen(false);
    else if (graphOpen) setGraphOpen(false);
    else if (editorOpen) {
      if (editorRequestCloseRef.current) editorRequestCloseRef.current();
      else setEditorOpen(false);
    }
    else if (subView !== 'none') setSubView('none');
    else if (activeTab !== 'home') setActiveTab('home');
    else void minimizeLaxApp();
  };

  useEffect(() => {
    return subscribeHardwareBackPressed(() => backActionRef.current());
  }, []);

  if (vaultLocked) {
    return (
      <>
        <VaultLockScreen onUnlock={unlockVault} />
        {introActive && <LaxOpeningSequence onComplete={handleIntroComplete} />}
      </>
    );
  }

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSubView('none');
    if (tab !== 'notes') {
      setSelectedFolderId(null);
    }
    if (tab !== 'discover') {
      setDiscoverTagFilter('');
    }
  };

  const openCreateFolder = () => {
    setEditingFolder(null);
    setFolderModalOpen(true);
  };

  const openRenameFolder = (folder: FolderRecord) => {
    setEditingFolder(folder);
    setFolderModalOpen(true);
  };

  const handleSelectFolder = (folder: FolderRecord) => {
    setSelectedFolderId(folder.id);
    setSubView('none');
    setActiveTab('notes');
  };

  const handleSaveNote = (payload: {
    id?: string;
    title: string;
    content: string;
    category: string;
    folderId: string | null;
    pinned: boolean;
    properties?: Record<string, NotePropertyValue>;
    propertyTypes?: Record<string, NotePropertyType>;
  }) => {
    if (payload.id) {
      updateNote(payload.id, payload);
    } else {
      createNote(payload);
    }
  };

  const handleSaveFolder = (name: string, folderId?: string) => {
    if (folderId) {
      renameFolder(folderId, name);
    } else {
      createFolder({ name });
    }
  };

  const handleCycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const cur = db.profile.theme ?? 'dark';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    updateProfile({ theme: next });
  };

  const handleExportZip = () => {
    downloadUint8Array(
      exportZipBytes(),
      `lax-markdown-workspace-${getLocalIsoDate()}.zip`,
    );
  };

  const renderScreen = () => {
    if (subView === 'folders') {
      return (
        <FoldersView
          onBack={() => setSubView('none')}
          onSelectFolder={handleSelectFolder}
          onCreateFolder={openCreateFolder}
          onRenameFolder={openRenameFolder}
        />
      );
    }

    if (subView === 'podcast') {
      return (
        <PodcastView
          onBack={() => setSubView('none')}
          onCreateNote={openCreateNote}
        />
      );
    }

    switch (activeTab) {
      case 'home':
        return (
          <HomeView
            onOpenProfile={() => setSettingsOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenMyNotes={() => {
              setSelectedFolderId(null);
              setActiveTab('notes');
            }}
            onOpenCreatePodcast={() => setSubView('podcast')}
            onOpenAiCreate={() => setActiveTab('ai')}
            onOpenDailyNote={openDailyNote}
            onOpenQuickCapture={() => setQuickCaptureOpen(true)}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenTasks={() => setActiveTab('tasks')}
            onOpenDatabase={() => setActiveTab('database')}
            onOpenGraph={() => setGraphOpen(true)}
            onSelectFolder={handleSelectFolder}
            onSeeAllFolders={() => setSubView('folders')}
            onCreateFolder={openCreateFolder}
            onOpenNote={openEditNote}
            onCreateNote={openCreateNote}
          />
        );
      case 'notes':
        return (
          <NotesView
            selectedFolderId={selectedFolderId}
            onClearFolderFilter={() => setSelectedFolderId(null)}
            onCreateNote={openCreateNote}
            onOpenNote={openEditNote}
          />
        );
      case 'tasks':
        return <TasksView onOpenNote={openEditNote} />;
      case 'database':
        return <DatabaseView onOpenNote={openEditNote} />;
      case 'ai':
      case 'chat':
        return (
          <AiView
            mode={activeTab}
            onOpenSettings={() => setSettingsOpen(true)}
            onNoteCreated={() => {
              setSelectedFolderId(null);
              setActiveTab('notes');
            }}
            onOpenCitedNote={openNoteByTitle}
          />
        );
      case 'discover':
        return (
          <DiscoverView
            onOpenNote={openEditNote}
            initialTagFilter={discoverTagFilter}
          />
        );
    }
  };

  return (
    <MobileShell
      bottomDock={
        <FloatingTabBar activeTab={activeTab} onSelectTab={handleSelectTab} />
      }
    >
      {persistenceError && (
        <div
          role="alert"
          className="shrink-0 mx-4 mt-2 px-4 py-2.5 rounded-2xl bg-red-500/15 border border-red-400/35 text-xs text-red-200 flex items-center justify-between gap-2 z-40"
        >
          <span>{persistenceError}</span>
          <button
            type="button"
            onClick={clearPersistenceError}
            className="shrink-0 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-medium text-white hover:bg-white/20"
          >
            Dismiss
          </button>
        </div>
      )}
      <div className={workspaceSettling ? 'lax-workspace-enter flex-1 flex flex-col overflow-hidden' : 'flex-1 flex flex-col overflow-hidden'}>
        {renderScreen()}
      </div>

      <NoteEditorModal
        open={editorOpen}
        note={editingNote}
        defaultFolderId={selectedFolderId}
        folders={activeFolders}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveNote}
        onDelete={deleteNote}
        onOpenNoteByTitle={openNoteByTitle}
        onSelectTag={(tag) => {
          setEditorOpen(false);
          setDiscoverTagFilter(tag);
          setActiveTab('discover');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        requestCloseRef={editorRequestCloseRef}
      />

      <FolderModal
        open={folderModalOpen}
        folder={editingFolder}
        onClose={() => setFolderModalOpen(false)}
        onSubmit={handleSaveFolder}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onReplayIntro={() => setIntroActive(true)}
      />

      <NotificationsModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />

      <QuickCaptureModal
        open={quickCaptureOpen}
        initialMode={quickCaptureMode}
        onClose={() => {
          setQuickCaptureOpen(false);
          setQuickCaptureMode('note');
        }}
        onOpenNote={(id) => {
          const found = activeNotes.find((n) => n.id === id);
          if (found) openEditNote(found);
        }}
      />

      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onSelectNote={openEditNote}
        onCreateNote={openCreateNote}
        onOpenDailyNote={openDailyNote}
        onOpenQuickCapture={() => setQuickCaptureOpen(true)}
        onOpenTasks={() => setActiveTab('tasks')}
        onOpenDatabase={() => setActiveTab('database')}
        onOpenGraph={() => setGraphOpen(true)}
        onOpenAi={() => setActiveTab('ai')}
        onOpenDiscover={() => setActiveTab('discover')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onCycleTheme={handleCycleTheme}
        onExportZip={handleExportZip}
      />

      <KnowledgeGraphModal
        open={graphOpen}
        notes={activeNotes}
        onClose={() => setGraphOpen(false)}
        onSelectNote={openEditNote}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {introActive && <LaxOpeningSequence onComplete={handleIntroComplete} />}
    </MobileShell>
  );
}

export function App() {
  return (
    <LaxDbProvider>
      <LaxWorkspace />
    </LaxDbProvider>
  );
}

export default App;
