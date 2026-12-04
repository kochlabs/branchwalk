import { Badge, CloseButton, Loader, ScrollArea, Text } from '@mantine/core';
import { IconAlertCircle, IconBell, IconListTree, IconTable } from '@tabler/icons-react';
import { TRAPS_TAB, useApp, type ResultTab } from '../store';
import { ResultsGrid } from './ResultsGrid';
import { TableView } from './TableView';
import { TrapsView } from './TrapsView';
import classes from './ResultsPane.module.css';
import { PaneBoundary } from './PaneBoundary';
import { showMenu } from '../contextMenu';
import { tabMenu } from '../menus';

export function ResultsPane() {
  const tabs = useApp((s) => s.tabs);
  const active = useApp((s) => s.activeTab);
  const unseen = useApp((s) => s.trapsUnseen);
  const trapRunning = useApp((s) => s.status?.trapRunning);
  const { setActiveTab, closeTab } = useApp.getState();

  return (
    <div className={classes.root}>
      <ScrollArea type="never" className={classes.strip}>
        <div className={classes.tabs}>
          <div className={classes.tab} data-active={active === TRAPS_TAB || undefined} onClick={() => setActiveTab(TRAPS_TAB)}>
            <IconBell size={14} color={trapRunning ? 'var(--mantine-color-teal-5)' : undefined} />
            <span>Traps</span>
            {unseen > 0 && <Badge size="xs" color="orange" circle={unseen < 10}>{unseen > 99 ? '99+' : unseen}</Badge>}
          </div>
          {tabs.map((t) => (
            <div
              key={t.id}
              className={classes.tab}
              data-active={active === t.id || undefined}
              onClick={() => setActiveTab(t.id)}
              onAuxClick={(e) => { if (e.button === 1) closeTab(t.id); }}
              onContextMenu={(e) => showMenu(tabMenu(t), e)}
              title={`${t.title} @ ${t.agentName}`}
            >
              <TabIcon t={t} />
              <span className={classes.title}>{t.title}</span>
              <CloseButton size="xs" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }} />
            </div>
          ))}
        </div>
      </ScrollArea>
      <div className={classes.body}>
        {active === TRAPS_TAB && <PaneBoundary><TrapsView /></PaneBoundary>}
        {tabs.map((t) => (
          <div key={t.id} style={{ display: t.id === active ? 'contents' : 'none' }}>
            {t.id === active && (
              <PaneBoundary resetKeys={[t.id, t.version]}>
                {t.kind === 'table' ? <TableView tab={t} /> : <ResultsGrid tab={t} />}
              </PaneBoundary>
            )}
          </div>
        ))}
        {active !== TRAPS_TAB && !tabs.some((t) => t.id === active) && (
          <Text c="dimmed" size="sm" p="md">Results of Get, Walk and Table operations show up here.</Text>
        )}
      </div>
    </div>
  );
}

function TabIcon({ t }: { t: ResultTab }) {
  if (t.state === 'running') return <Loader size={12} />;
  if (t.state === 'error') return <IconAlertCircle size={14} color="var(--mantine-color-red-6)" />;
  if (t.kind === 'table') return <IconTable size={14} color="var(--mantine-color-grape-5)" />;
  return <IconListTree size={14} color="var(--mantine-color-blue-5)" />;
}
