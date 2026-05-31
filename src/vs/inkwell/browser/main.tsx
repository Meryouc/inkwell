/*---------------------------------------------------------------------------------------------
 *  Inkwell renderer entry point.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.js';
import { installCrashReporter } from './state/CrashReporter.js';

// Import Design C stylesheet — single consolidated CSS bundle.
import './inkwell.css';

installCrashReporter();

const root = document.getElementById('inkwell-root')!;
createRoot(root).render(<App />);
