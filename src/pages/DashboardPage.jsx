import { ROLE } from '@/config';
import { AdminDashboard } from '@/components/dashboards/AdminDashboard';
import { EmployeeDashboard } from '@/components/dashboards/EmployeeDashboard';
import { ManagerDashboard } from '@/components/dashboards/ManagerDashboard';
import { PageHeader } from '@/components/ui/Display';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useServiceQuery } from '@/hooks/useService';
import { dashboardService } from '@/services';

const VIEWS = {
  [ROLE.ADMIN]: { Dashboard: AdminDashboard, description: 'Every project across the five SR&ED stages.' },
  [ROLE.MANAGER]: { Dashboard: ManagerDashboard, description: 'Reviews and progress on the projects you manage.' },
  [ROLE.EMPLOYEE]: { Dashboard: EmployeeDashboard, description: 'What to collect next on your assigned projects.' },
};

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function DashboardPage() {
  const { user } = useAuth();
  const query = useServiceQuery(['dashboard'], dashboardService.getDashboard);
  const { Dashboard, description } = VIEWS[user.roleId];
  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(' ')[0]}`} description={description} />
      <QueryBoundary query={query} rows={8}>{(data) => <Dashboard data={data} />}</QueryBoundary>
    </>
  );
}
