import { Building2, Files, FolderKanban, History, LayoutDashboard, Lightbulb, ShieldCheck, Users } from 'lucide-react';
import { PERMISSION as P } from '@/config';

/** Entries without a permission are shown to everyone. */
export const NAVIGATION = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/clients', label: 'Clients', icon: Building2, permission: P.CLIENT_VIEW },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/documents', label: 'Documents', icon: Files },
  { to: '/ideas', label: 'Project ideas', icon: Lightbulb, permission: P.IDEA_VIEW },
  { to: '/employees', label: 'Employees', icon: Users, permission: P.EMPLOYEE_VIEW },
  { to: '/permissions', label: 'Permissions', icon: ShieldCheck, permission: P.PERMISSION_MANAGE },
  { to: '/activity', label: 'Activity', icon: History, permission: P.ACTIVITY_VIEW },
];
