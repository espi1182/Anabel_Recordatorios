import { Route, Routes } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { DatabaseGate } from '@/components/common/DatabaseGate';
import { ToastProvider } from '@/components/common/Toast';
import { ReminderEditorProvider } from '@/components/reminders/ReminderEditorProvider';
import DashboardPage from '@/pages/Dashboard/DashboardPage';
import RemindersPage from '@/pages/Reminders/RemindersPage';
import CalendarPage from '@/pages/Calendar/CalendarPage';
import SettingsPage from '@/pages/Settings/SettingsPage';
import NotFoundPage from '@/pages/NotFoundPage';

export default function App() {
  return (
    <DatabaseGate>
      <ToastProvider>
        <ReminderEditorProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="calendario" element={<CalendarPage />} />
              <Route path="recordatorios" element={<RemindersPage />} />
              <Route path="configuracion" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ReminderEditorProvider>
      </ToastProvider>
    </DatabaseGate>
  );
}
