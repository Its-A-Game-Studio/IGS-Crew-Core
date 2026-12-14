import { lazy, Suspense, useState } from 'react';
import studioLogo from './assets/images/igs-logo.png';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AuthGate } from './components/AuthGate';
import { TopBar, type NavSection } from './components/TopBar';
import { ProductionBoard } from './components/ProductionBoard';
import { ModelDetail } from './components/ModelDetail';
import { TeamView } from './components/TeamView';
import { ProfileView } from './components/ProfileView';
import { NewModelModal } from './components/NewModelModal';

const InfoView = lazy(() => import('./components/InfoView'));

function ModelboardShell() {
  const { accessState } = useWorkspace();
  const [activeSection, setActiveSection] = useState<NavSection>('board');
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [newModelOpen, setNewModelOpen] = useState(false);

  if (accessState !== 'ready') {
    return <AuthGate />;
  }

  const handleNavigate = (section: NavSection) => {
    setSelectedModelId(null);
    setActiveSection(section);
  };

  return (
    <div className="flex-1 bg-[#F5F5F0] text-[#171717] dark:bg-[#111110] dark:text-[#F5F5F0] flex flex-col transition-colors duration-150">
      <TopBar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onOpenNewModel={() => setNewModelOpen(true)}
      />

      <div className="flex-1">
        {selectedModelId ? (
          <ModelDetail
            modelId={selectedModelId}
            onBack={() => setSelectedModelId(null)}
          />
        ) : activeSection === 'info' ? (
          <Suspense fallback={<p className="p-8">Loading building guide…</p>}>
            <InfoView />
          </Suspense>
        ) : activeSection === 'team' ? (
          <TeamView />
        ) : activeSection === 'profile' ? (
          <ProfileView />
        ) : (
          <ProductionBoard
            mode={activeSection === 'my-tasks' ? 'my-tasks' : 'all'}
            onSelectModel={(id) => setSelectedModelId(id)}
            onOpenNewModel={() => setNewModelOpen(true)}
          />
        )}
      </div>

      <NewModelModal
        open={newModelOpen}
        onClose={() => setNewModelOpen(false)}
        onPublished={() => {
          setNewModelOpen(false);
          handleNavigate('board');
        }}
        onCreated={(id) => {
          setNewModelOpen(false);
          setActiveSection('board');
          setSelectedModelId(id);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <WorkspaceProvider>
          {import.meta.env.DEV && (
            <div className="bg-amber-300 text-black text-center text-xs font-semibold py-1">
              {import.meta.env.MODE === 'sandbox'
                ? 'Local sandbox · Simulated sign-in and local data'
                : 'Local preview · Real Firebase accounts and live data'}
            </div>
          )}
          <ModelboardShell />
        </WorkspaceProvider>
      </ErrorBoundary>
      <footer className="flex items-center justify-center gap-2 py-3 font-ui text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-600 dark:text-neutral-400">
        <img src={studioLogo} alt="" width="30" height="20" className="rounded-sm" />
        Its A Game Studio
      </footer>
    </ThemeProvider>
  );
}
