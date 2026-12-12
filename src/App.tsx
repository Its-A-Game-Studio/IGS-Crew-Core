import { useState } from 'react';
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
    <div className="min-h-screen bg-[#F5F5F0] text-[#171717] dark:bg-[#111110] dark:text-[#F5F5F0] flex flex-col transition-colors duration-150">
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
          <ModelboardShell />
        </WorkspaceProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
