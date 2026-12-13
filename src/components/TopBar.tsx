import { Moon, Plus, Sun } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';

export type NavSection = 'board' | 'my-tasks' | 'team' | 'info' | 'profile';

interface TopBarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenNewModel: () => void;
}

export function TopBar({ activeSection, onNavigate, onOpenNewModel }: TopBarProps) {
  const { currentMember } = useWorkspace();
  const { theme, toggleTheme } = useTheme();
  const isManagerOrOwner =
    currentMember?.role === 'owner' || currentMember?.role === 'manager';

  const navItems: { id: NavSection; label: string; visible: boolean }[] = [
    { id: 'board', label: 'Production Board', visible: true },
    { id: 'my-tasks', label: 'My Tasks', visible: true },
    { id: 'team', label: 'Team', visible: isManagerOrOwner },
    { id: 'info', label: 'Info', visible: true },
    { id: 'profile', label: 'Profile', visible: true },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#F5F5F0]/95 dark:bg-[#111110]/95 backdrop-blur-sm border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-wrap lg:flex-nowrap items-center justify-between lg:h-16 pt-2 lg:pt-0">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('board')}
          className="font-ui text-base font-bold tracking-[0.14em] text-[#171717] dark:text-[#F5F5F0] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
        >
          MODELBOARD
        </button>

        {/* Zone 2: Minimal Single-Line Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="order-last lg:order-none w-full lg:w-auto flex items-center justify-between gap-3 sm:gap-7 overflow-x-auto"
        >
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-3 lg:py-5 font-ui text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#171717] dark:text-[#F5F5F0] font-semibold'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] font-medium'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#171717] dark:bg-[#F5C542]"
                    />
                  )}
                </button>
              );
            })}
        </nav>

        {/* Zone 3: Theme Toggle + Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="p-2 border border-[#E5E5E5] dark:border-[#2D2D2A] bg-white dark:bg-[#1A1A18] text-neutral-700 dark:text-neutral-300 hover:border-[#171717] dark:hover:border-[#F5C542] transition-colors shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[#F5C542]" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>

          {isManagerOrOwner ? (
            <button
              type="button"
              onClick={onOpenNewModel}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
              <span className="hidden sm:inline">Add New Model</span>
              <span className="sm:hidden">New</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="font-ui text-xs text-neutral-600 dark:text-neutral-300 hover:text-[#171717] dark:hover:text-[#F5F5F0] transition-colors whitespace-nowrap shrink-0 max-w-[80px] sm:max-w-[140px] truncate cursor-pointer"
            >
              {currentMember?.displayName || 'Modeler'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
