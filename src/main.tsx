import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/red-hat-text';
import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/jetbrains-mono';
import 'katex/dist/katex.min.css';
import './design-system/tokens.css';
import './design-system/base.css';
import './design-system/components.css';
import './design-system/layout.css';
import { App } from './app/App';
import { invalidateTheme } from './rendering/theme';

// Fonts change canvas text metrics: refresh scenes once they are ready.
document.fonts?.ready.then(() => invalidateTheme()).catch(() => undefined);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
