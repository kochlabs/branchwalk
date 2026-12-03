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

export default function App() {
  const theme = useApp((s) => s.settings?.theme);
  const { setColorScheme } = useMantineColorScheme();

  useEffect(() => { useApp.getState().init(); }, []);
  useEffect(() => { if (theme) setColorScheme(theme); }, [theme, setColorScheme]);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopBar />
      <PanelGroup orientation="horizontal" style={{ flex: 1, minHeight: 0 }}>
        <Panel defaultSize="24%" minSize={220} style={{ background: 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))' }}>
          <MibTree />
        </Panel>
        <Separator className="resize-handle-h" />
        <Panel minSize="40%">
          <PanelGroup orientation="vertical">
            <Panel defaultSize="46%" minSize={160}>
              <NodeDetails />
            </Panel>
            <Separator className="resize-handle-v" />
            <Panel minSize={140}>
              <ResultsPane />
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
