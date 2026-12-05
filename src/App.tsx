import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { LaxDbProvider, useLaxDb } from './context/LaxDbContext';
import { MobileShell } from './components/layout/MobileShell';
import { FloatingTabBar } from './components/layout/FloatingTabBar';
import { HomeView } from './views/HomeView';
import { NotesView } from './views/NotesView';
import { FoldersView } from './views/FoldersView';
import { AiView } from './views/AiView';
import { PodcastView } from './views/PodcastView';
import { DiscoverView } from './views/DiscoverView';
import { NoteEditorModal } from './components/modals/NoteEditorModal';
import { FolderModal } from './components/modals/FolderModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { NotificationsModal } from './components/modals/NotificationsModal';
import type { FolderRecord, NavTab, NoteRecord } from './types/lax';

type SubView = 'none' | 'folders' | 'podcast';

function LaxWorkspace() {
  const { db, createFolder, renameFolder, createNote, updateNote, deleteNote } =
    useLaxDb();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [subView, setSubView] = useState<SubView>('none');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteRecord | null>(null);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderRecord | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);
      StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
      StatusBar.setBackgroundColor({ color: '#000000' }).catch(() => undefined);
    }
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSubView('none');
    if (tab !== 'notes') {
      setSelectedFolderId(null);
    }
  };

  const openCreateNote = () => {
    setEditingNote(null);
    setEditorOpen(true);
  };

  const openEditNote = (note: NoteRecord) => {
    setEditingNote(note);
    setEditorOpen(true);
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
          />
        );
      case 'discover':
        return <DiscoverView onOpenNote={openEditNote} />;
    }
  };

  return (
    <MobileShell
      bottomDock={
        <FloatingTabBar activeTab={activeTab} onSelectTab={handleSelectTab} />
      }
    >
      {renderScreen()}

      <NoteEditorModal
        open={editorOpen}
        note={editingNote}
        defaultFolderId={selectedFolderId}
        folders={db.folders}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveNote}
        onDelete={deleteNote}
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
      />

      <NotificationsModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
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
