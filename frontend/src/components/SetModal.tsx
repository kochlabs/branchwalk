import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { api } from '../api';
import { useApp } from '../store';
import type { NodeDetail } from '../types';

const TYPES = [
  { value: 'i', label: 'INTEGER' },
  { value: 'u', label: 'Unsigned32 / Gauge32' },
  { value: 'c', label: 'Counter32' },
  { value: 'C', label: 'Counter64' },
  { value: 't', label: 'TimeTicks' },
  { value: 'a', label: 'IpAddress' },
  { value: 'o', label: 'OBJECT IDENTIFIER' },
  { value: 's', label: 'OCTET STRING (text)' },
  { value: 'x', label: 'OCTET STRING (hex)' },
];

/** Pick the SET type the MIB says this object has. */
function typeFor(d: NodeDetail | null): string {
  const t = d?.type;
  if (!t) return 's';
  const chain = t.chain ?? [];
  if (chain.includes('IpAddress')) return 'a';
  if (chain.includes('TimeTicks')) return 't';
  if (chain.includes('Counter64')) return 'C';
  if (chain.includes('Counter32')) return 'c';
  if (chain.includes('Gauge32') || chain.includes('Unsigned32')) return 'u';
  switch (t.baseType) {
    case 'Integer32': case 'Enum': case 'Integer64': return 'i';
    case 'Unsigned32': case 'Unsigned64': return 'u';
    case 'ObjectIdentifier': return 'o';
    case 'OctetString': case 'Bits': return t.displayHint && !/a|t/.test(t.displayHint) ? 'x' : 's';
  }
  return 's';
}

export function SetModal() {
  const target = useApp((s) => s.setModal);
  const agent = useApp((s) => s.activeAgent());
  const [d, setD] = useState<NodeDetail | null>(null);
  const [oid, setOid] = useState('');
  const [type, setType] = useState('s');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setOid(target.oid);
    setValue('');
    // Resolve the object (strip the instance until we hit it).
    (async () => {
      const parts = target.oid.split('.');
      for (let n = parts.length; n > 0; n--) {
        try {
          const det = await api.detail(parts.slice(0, n).join('.'));
          setD(det);
          setType(typeFor(det));
          return;
        } catch { /* keep trimming */ }
      }
      setD(null);
    })();
  }, [target]);

  const close = () => useApp.getState().openSet(null);
  const submit = async () => {
    setBusy(true);
    const ok = await useApp.getState().runSet(oid, type, value);
    setBusy(false);
    if (ok) close();
  };

  const enums = d?.type?.enums;
  return (
    <Modal opened={!!target} onClose={close} title={`Set ${d?.name ?? ''}`} size="lg">
      <Stack gap="sm">
        <TextInput label="Object instance" ff="monospace" value={oid} onChange={(e) => setOid(e.currentTarget.value)} spellCheck={false} />
        <Group grow align="flex-start">
          <Select label="Type" data={TYPES} value={type} onChange={(v) => setType(v ?? 's')} allowDeselect={false} />
          {enums?.length ? (
            <Select label="Value" data={enums.map((e) => ({ value: String(e.value), label: `${e.name} (${e.value})` }))}
              value={value} onChange={(v) => setValue(v ?? '')} searchable data-autofocus />
          ) : (
            <TextInput label="Value" value={value} onChange={(e) => setValue(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()} data-autofocus
              description={d?.type?.ranges?.length ? `Range ${d.type.ranges.map((r) => `${r.min}..${r.max}`).join(' | ')}` : d?.type?.displayHint ? `Hint ${d.type.displayHint}` : undefined} />
          )}
        </Group>
        <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
          <Text size="sm">This writes to <b>{agent?.name}</b> ({agent?.host}). There is no undo.</Text>
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>Cancel</Button>
          <Button color="yellow" loading={busy} onClick={submit} disabled={!oid}>Set value</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
