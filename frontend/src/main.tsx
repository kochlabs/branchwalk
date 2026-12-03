import React from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/spotlight/styles.css';
import './global.css';
import App from './App';
import { PaneBoundary } from './components/PaneBoundary';

const theme = createTheme({
  primaryColor: 'blue',
  defaultRadius: 'md',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif',
  fontFamilyMonospace: '"SF Mono", "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace',
  cursorType: 'pointer',
});

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MantineProvider
      theme={theme}
      defaultColorScheme="auto"
      colorSchemeManager={localStorageColorSchemeManager({ key: 'mib-browser-scheme' })}
    >
      <Notifications position="bottom-right" limit={4} />
      <PaneBoundary><App /></PaneBoundary>
    </MantineProvider>
  </React.StrictMode>,
);
