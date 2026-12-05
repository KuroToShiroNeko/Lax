import { Compass, FileText, Home, MessageSquare, Sparkles } from 'lucide-react';
import type { NavTab } from '../../types/lax';

interface FloatingTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const TABS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ai', label: 'Lax AI', icon: Sparkles },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'discover', label: 'Discover', icon: Compass },
];

export function FloatingTabBar({ activeTab, onSelectTab }: FloatingTabBarProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2.5 p-2 bg-[#1A1A1A]/80 backdrop-blur-2xl rounded-full border border-white/5 z-40"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        const isAi = tab.id === 'ai';

        let pillClasses = 'bg-white text-black';
        if (isActive && !isAi) {
          pillClasses = 'nav-pill-orange text-black shadow-lg shadow-orange-500/20';
        } else if (isAi) {
          pillClasses = isActive
            ? 'nav-pill-purple text-white ring-2 ring-white/40 shadow-lg shadow-purple-400/25'
            : 'nav-pill-purple text-white';
        }

        return (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            aria-label={tab.label}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-95 ${pillClasses}`}
          >
            <Icon className="w-5 h-5" strokeWidth={2} />
          </button>
        );
      })}
    </nav>
  );
}
