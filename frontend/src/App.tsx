import { useEffect } from 'react';
import { Group as PanelGroup, Panel, Separator } from 'react-resizable-panels';
import { useMantineColorScheme } from '@mantine/core';
import { useApp } from './store';
import { TopBar, StatusBar } from './components/TopBar';
import { MibTree } from './components/MibTree';
import { NodeDetails } from './components/NodeDetails';
import { ResultsPane } from './components/ResultsPane';
import { CommandPalette } from './components/CommandPalette';
import { AgentModal } from './components/AgentModal';
import { MibManager } from './components/MibManager';
import { SetModal } from './components/SetModal';
import { PaneBoundary } from './components/PaneBoundary';

export default function App() {
  const theme = useApp((s) => s.settings?.theme);
  const selected = useApp((s) => s.selected);
  const activeTab = useApp((s) => s.activeTab);
  const { setColorScheme } = useMantineColorScheme();

  useEffect(() => { useApp.getState().init(); }, []);
  useEffect(() => { if (theme) setColorScheme(theme); }, [theme, setColorScheme]);

  return (
    // data-file-drop-target: Wails v3 only delivers OS file drops onto marked elements.
    <div data-file-drop-target id="app-root" style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopBar />
      <PanelGroup orientation="horizontal" style={{ flex: 1, minHeight: 0 }}>
        <Panel defaultSize="24%" minSize={220} style={{ background: 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))' }}>
          <PaneBoundary><MibTree /></PaneBoundary>
        </Panel>
        <Separator className="resize-handle-h" />
        <Panel minSize="40%">
          <PanelGroup orientation="vertical">
            <Panel defaultSize="46%" minSize={160}>
              <PaneBoundary resetKeys={[selected]}><NodeDetails /></PaneBoundary>
            </Panel>
            <Separator className="resize-handle-v" />
            <Panel minSize={140}>
              <PaneBoundary resetKeys={[activeTab]}><ResultsPane /></PaneBoundary>
            </Panel>
          </PanelGroup>
        </Panel>
      </PanelGroup>
      <StatusBar />
      <CommandPalette />
      <AgentModal />
      <MibManager />
      <SetModal />
    </div>
  );
}
