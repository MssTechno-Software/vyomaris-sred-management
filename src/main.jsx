import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter/opsz.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import './styles/login.css';
import { App } from './App';
import { env } from './config';
import { ConfigurationError } from './components/shared/ConfigurationError';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { createQueryClient } from './lib/queryClient';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {env.problems.length ? <ConfigurationError problems={env.problems} /> : (
        <QueryClientProvider client={createQueryClient()}>
          <BrowserRouter>
            <ToastProvider>
              <AuthProvider>
                <App />
              </AuthProvider>
            </ToastProvider>
          </BrowserRouter>
        </QueryClientProvider>
      )}
    </ErrorBoundary>
  </StrictMode>,
);
