import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'sirdar-force-graph/style.css';
import './app.css';
import { App } from './App.js';

const element = document.querySelector('#app');
if (element === null) throw new Error('incomplete page');

createRoot(element).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
