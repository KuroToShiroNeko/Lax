import { useLaxDb } from '../context/LaxDbContext';
import { FolderCarousel } from '../components/home/FolderCarousel';
import { HeroAiCard } from '../components/home/HeroAiCard';
import { LatestNotesSection } from '../components/home/LatestNotesSection';
import { UserHeader } from '../components/home/UserHeader';
import type { FolderRecord, NoteRecord } from '../types/lax';

interface HomeViewProps {
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenNotifications: () => void;
  onOpenMyNotes: () => void;
  onOpenCreatePodcast: () => void;
  onOpenAiCreate: () => void;
  onSelectFolder: (folder: FolderRecord) => void;
  onSeeAllFolders: () => void;
  onCreateFolder: () => void;
  onOpenNote: (note: NoteRecord) => void;
  onCreateNote: () => void;
}

export function HomeView({
  onOpenProfile,
  onOpenSettings,
  onOpenNotifications,
  onOpenMyNotes,
  onOpenCreatePodcast,
  onOpenAiCreate,
  onSelectFolder,
  onSeeAllFolders,
  onCreateFolder,
  onOpenNote,
  onCreateNote,
}: HomeViewProps) {
  const { db, unreadNotificationsCount, queryNotes } = useLaxDb();
  const latestNotes = queryNotes({ limit: 5 });

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <UserHeader
        displayName={db.profile.displayName}
        avatarDataUrl={db.profile.avatarDataUrl}
        unreadCount={unreadNotificationsCount}
        onOpenProfile={onOpenProfile}
        onOpenSettings={onOpenSettings}
        onOpenNotifications={onOpenNotifications}
      />

      <main className="flex-1 overflow-y-auto hide-scrollbar">
        <HeroAiCard
          onOpenMyNotes={onOpenMyNotes}
          onOpenCreatePodcast={onOpenCreatePodcast}
          onOpenAiCreate={onOpenAiCreate}
        />

        <FolderCarousel
          folders={db.folders}
          notes={db.notes}
          onSelectFolder={onSelectFolder}
          onSeeAll={onSeeAllFolders}
          onCreateFolder={onCreateFolder}
        />

        <LatestNotesSection
          notes={latestNotes}
          folders={db.folders}
          onOpenNote={onOpenNote}
          onSeeAll={onOpenMyNotes}
          onCreateNote={onCreateNote}
        />
      </main>
    </div>
  );
}
