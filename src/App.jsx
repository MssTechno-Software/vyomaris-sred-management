import { Navigate, Route, Routes } from 'react-router-dom';
import { PERMISSION as P } from '@/config';
import { RequireAuth, RequirePermission } from '@/components/shared/RouteGuards';
import { AppLayout } from '@/components/layout/AppLayout';
import { ActivityPage } from '@/pages/ActivityPage';
import { ClientPage } from '@/pages/ClientPage';
import { ClientsPage } from '@/pages/ClientsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DocumentsPage } from '@/pages/DocumentsPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { IdeasPage } from '@/pages/IdeasPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PermissionsPage } from '@/pages/PermissionsPage';
import { ProjectPage } from '@/pages/ProjectPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { QuestionnairePage } from '@/pages/QuestionnairePage';
import { SetPasswordPage } from '@/pages/SetPasswordPage';

const guard = (permission, page) => <RequirePermission permission={permission}>{page}</RequirePermission>;

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/set-password" element={<SetPasswordPage />} />
      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:projectId" element={<ProjectPage />} />
        <Route path="projects/:projectId/questionnaire" element={<QuestionnairePage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="clients" element={guard(P.CLIENT_VIEW, <ClientsPage />)} />
        <Route path="clients/:clientId" element={guard(P.CLIENT_VIEW, <ClientPage />)} />
        <Route path="ideas" element={guard(P.IDEA_VIEW, <IdeasPage />)} />
        <Route path="permissions" element={guard(P.PERMISSION_MANAGE, <PermissionsPage />)} />
        <Route path="employees" element={guard(P.EMPLOYEE_VIEW, <EmployeesPage />)} />
        <Route path="activity" element={guard(P.ACTIVITY_VIEW, <ActivityPage />)} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
