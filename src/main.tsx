import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProfileImageProvider } from '@/contexts/ProfileImageContext';
import { SidebarProvider } from '@/contexts/SidebarContext';
import { PendingAssessmentsProvider } from '@/contexts/PendingAssessmentsContext';
import { PendingInterviewsProvider } from '@/contexts/PendingInterviewsContext';
import { LearningAlertsProvider } from '@/contexts/LearningAlertsContext';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { installInvisibleCharGuard } from '@/utils/invisible-chars.utils';

// No field anywhere accepts invisible characters: a value of only a zero-width space looked empty but passed
// "required". Installed before the first render, so it covers every input and textarea in the app.
installInvisibleCharGuard();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ErrorBoundary>
          <AuthProvider>
            <ToastProvider>
              <ProfileImageProvider>
                <SidebarProvider>
                  <PendingAssessmentsProvider>
                    <PendingInterviewsProvider>
                      <LearningAlertsProvider>
                        <App />
                      </LearningAlertsProvider>
                    </PendingInterviewsProvider>
                  </PendingAssessmentsProvider>
                </SidebarProvider>
              </ProfileImageProvider>
            </ToastProvider>
          </AuthProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>
);
