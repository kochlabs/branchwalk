import { useEffect, useState } from 'react';
import {
  Alert, Button, Divider, Group, Modal, NavLink, NumberInput, PasswordInput, ScrollArea, SegmentedControl,
  Select, SimpleGrid, Stack, Text, TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconPlus, IconServer, IconTrash, IconX } from '@tabler/icons-react';
import { api, errMsg } from '../api';
import { useApp } from '../store';
import type { Agent, Row } from '../types';

const blank = (): Agent => ({
  id: '', name: '', host: '', port: 161, version: '2c', community: 'public', timeoutMs: 3000, retries: 1,
  maxRepetitions: 25, secLevel: 'authPriv', authProto: 'SHA256', privProto: 'AES',
});

export function AgentModal() {
  const opened = useApp((s) => s.agentModal);
  const settings = useApp((s) => s.settings);
  const agents = settings?.agents ?? [];
  const [editing, setEditing] = useState<Agent>(blank());
  const [test, setTest] = useState<{ ok: boolean; rows?: Row[]; error?: string; ms?: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (opened) {
      const cur = agents.find((a) => a.id === settings?.activeAgentId) ?? agents[0];
      setEditing(cur ? { ...cur } : blank());
      setTest(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const set = <K extends keyof Agent>(k: K, v: Agent[K]) => { setEditing((e) => ({ ...e, [k]: v })); setTest(null); };
  const close = () => useApp.getState().openAgents(false);

  const save = async (activate = true) => {
    try {
      const saved = await api.saveAgent(editing);
      if (activate) await api.setActiveAgent(saved.id);
      await useApp.getState().refreshSettings();
      setEditing(saved);
      return saved;
    } catch (e) {
      notifications.show({ color: 'red', title: 'Could not save agent', message: errMsg(e) });
      return null;
    }
  };

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    const saved = await save(false);
    if (saved) {
      try {
        const r = await api.get(saved.id, ['1.3.6.1.2.1.1.5.0', '1.3.6.1.2.1.1.1.0', '1.3.6.1.2.1.1.3.0']);
        setTest({ ok: true, rows: r.rows ?? [], ms: r.ms });
      } catch (e) {
        setTest({ ok: false, error: errMsg(e) });
      }
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!editing.id) return;
    await api.deleteAgent(editing.id);
    await useApp.getState().refreshSettings();
    const rest = useApp.getState().settings?.agents ?? [];
    setEditing(rest[0] ? { ...rest[0] } : blank());
  };

  const v3 = editing.version === '3';
  return (
    <Modal opened={opened} onClose={close} title="Agents" size={880} padding={0}
      styles={{ header: { padding: '12px 16px' }, body: { padding: 0 } }}>
      <Group align="stretch" gap={0} wrap="nowrap" h={540}>
        <Stack w={220} gap={0} style={{ borderRight: '1px solid var(--mantine-color-default-border)' }}>
          <ScrollArea style={{ flex: 1 }}>
            {agents.map((a) => (
              <NavLink
                key={a.id}
                active={a.id === editing.id}
                label={a.name}
                description={`${a.host}:${a.port} · v${a.version}`}
                leftSection={<IconServer size={16} />}
                onClick={() => { setEditing({ ...a }); setTest(null); }}
              />
            ))}
          </ScrollArea>
          <Button m="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => { setEditing(blank()); setTest(null); }}>
            New agent
          </Button>
        </Stack>

        <Stack style={{ flex: 1 }} p="md" gap="sm">
          <ScrollArea style={{ flex: 1 }} offsetScrollbars>
            <Stack gap="sm">
              <SimpleGrid cols={3}>
                <TextInput label="Name" placeholder="core-sw-01" value={editing.name} onChange={(e) => set('name', e.currentTarget.value)} />
                <TextInput label="Host" placeholder="10.0.0.1 or hostname" required value={editing.host}
                  onChange={(e) => set('host', e.currentTarget.value)} spellCheck={false} data-autofocus />
                <NumberInput label="Port" min={1} max={65535} value={editing.port} onChange={(v) => set('port', Number(v) || 161)} />
              </SimpleGrid>
              <div>
                <Text size="sm" fw={500} mb={4}>Version</Text>
                <SegmentedControl value={editing.version} onChange={(v) => set('version', v as Agent['version'])}
                  data={[{ label: 'v1', value: '1' }, { label: 'v2c', value: '2c' }, { label: 'v3', value: '3' }]} />
              </div>

              {!v3 ? (
                <SimpleGrid cols={2}>
                  <PasswordInput label="Read community" value={editing.community ?? ''} onChange={(e) => set('community', e.currentTarget.value)} />
                  <PasswordInput label="Write community" description="Used for SET; falls back to read community"
                    value={editing.writeCommunity ?? ''} onChange={(e) => set('writeCommunity', e.currentTarget.value)} />
                </SimpleGrid>
              ) : (
                <>
                  <SimpleGrid cols={2}>
                    <TextInput label="User" value={editing.user ?? ''} onChange={(e) => set('user', e.currentTarget.value)} spellCheck={false} />
                    <Select label="Security level" value={editing.secLevel} allowDeselect={false}
                      onChange={(v) => set('secLevel', v as Agent['secLevel'])}
                      data={['noAuthNoPriv', 'authNoPriv', 'authPriv']} />
                  </SimpleGrid>
                  {editing.secLevel !== 'noAuthNoPriv' && (
                    <SimpleGrid cols={2}>
                      <Select label="Auth protocol" value={editing.authProto} allowDeselect={false}
                        onChange={(v) => set('authProto', v ?? 'SHA')}
                        data={['MD5', 'SHA', 'SHA224', 'SHA256', 'SHA384', 'SHA512']} />
                      <PasswordInput label="Auth passphrase" value={editing.authPass ?? ''} onChange={(e) => set('authPass', e.currentTarget.value)} />
                    </SimpleGrid>
                  )}
                  {editing.secLevel === 'authPriv' && (
                    <SimpleGrid cols={2}>
                      <Select label="Privacy protocol" value={editing.privProto} allowDeselect={false}
                        onChange={(v) => set('privProto', v ?? 'AES')}
                        data={[
                          { value: 'DES', label: 'DES' }, { value: 'AES', label: 'AES-128' },
                          { value: 'AES192', label: 'AES-192 (Blumenthal)' }, { value: 'AES256', label: 'AES-256 (Blumenthal)' },
                          { value: 'AES192C', label: 'AES-192 (Cisco/Reeder)' }, { value: 'AES256C', label: 'AES-256 (Cisco/Reeder)' },
                        ]} />
                      <PasswordInput label="Privacy passphrase" value={editing.privPass ?? ''} onChange={(e) => set('privPass', e.currentTarget.value)} />
                    </SimpleGrid>
                  )}
                  <SimpleGrid cols={2}>
                    <TextInput label="Context name" value={editing.contextName ?? ''} onChange={(e) => set('contextName', e.currentTarget.value)} />
                    <TextInput label="Context engine ID" placeholder="auto" value={editing.contextEngineId ?? ''} onChange={(e) => set('contextEngineId', e.currentTarget.value)} />
                  </SimpleGrid>
                </>
              )}

              <Divider label="Transport" labelPosition="left" />
              <SimpleGrid cols={3}>
                <NumberInput label="Timeout (ms)" min={100} step={500} value={editing.timeoutMs} onChange={(v) => set('timeoutMs', Number(v) || 3000)} />
                <NumberInput label="Retries" min={0} max={10} value={editing.retries} onChange={(v) => set('retries', Number(v) || 0)} />
                <NumberInput label="Max repetitions" description="GETBULK page size" min={1} max={200}
                  value={editing.maxRepetitions} onChange={(v) => set('maxRepetitions', Number(v) || 25)} />
              </SimpleGrid>

              {test && (test.ok ? (
                <Alert color="teal" icon={<IconCheck />} title={`Agent responded in ${test.ms} ms`}>
                  {(test.rows ?? []).map((r) => (
                    <Text key={r.oid} size="xs"><b>{r.name}</b>: {r.display || r.value}</Text>
                  ))}
                </Alert>
              ) : (
                <Alert color="red" icon={<IconX />} title="No response">{test.error}</Alert>
              ))}
              {settings?.secretsInFile && (
                <Text size="xs" c="yellow">No OS keychain was found; secrets are stored in the settings file (user-only permissions).</Text>
              )}
            </Stack>
          </ScrollArea>

          <Group justify="space-between">
            <Button variant="subtle" color="red" leftSection={<IconTrash size={14} />} disabled={!editing.id} onClick={remove}>Delete</Button>
            <Group gap="xs">
              <Button variant="default" loading={busy} onClick={runTest} disabled={!editing.host}>Test</Button>
              <Button disabled={!editing.host} onClick={async () => { if (await save(true)) close(); }}>Save & use</Button>
            </Group>
          </Group>
        </Stack>
      </Group>
    </Modal>
  );
}
