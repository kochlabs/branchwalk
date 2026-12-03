import type { ReactNode } from 'react';
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary';
import { Button, Code, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';

function Fallback({ error, resetErrorBoundary }: FallbackProps) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <Stack align="center" justify="center" h="100%" gap="xs" p="md">
      <IconAlertTriangle size={32} color="var(--mantine-color-red-6)" />
      <Text size="sm" fw={500}>This pane hit a bug and couldn't render.</Text>
      <Code block maw={520} style={{ whiteSpace: 'pre-wrap' }}>{msg}</Code>
      <Button size="xs" variant="light" onClick={resetErrorBoundary}>Try again</Button>
    </Stack>
  );
}

/** Keeps a crash in one pane from blanking the whole window. */
export function PaneBoundary({ children, resetKeys }: { children: ReactNode; resetKeys?: unknown[] }) {
  return (
    <ErrorBoundary FallbackComponent={Fallback} resetKeys={resetKeys} onError={(e) => console.error(e)}>
      {children}
    </ErrorBoundary>
  );
}
