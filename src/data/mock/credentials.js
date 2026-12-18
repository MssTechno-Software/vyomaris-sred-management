/** Demo sign-ins, deliberately visible. Real passwords must never exist in frontend code. */
import { ROLE } from '@/config';

export const DEMO_ACCOUNTS = [
  { roleId: ROLE.ADMIN, userId: 'usr_ananya', email: 'admin@dastra.demo', password: 'Admin@123' },
  { roleId: ROLE.MANAGER, userId: 'usr_vikram', email: 'manager@dastra.demo', password: 'Manager@123' },
  { roleId: ROLE.EMPLOYEE, userId: 'usr_arjun', email: 'employee@dastra.demo', password: 'Employee@123' },
];
export const DEFAULT_DEMO_PASSWORD = 'Welcome@123';
export const demoPasswordFor = (userId) =>
  DEMO_ACCOUNTS.find((account) => account.userId === userId)?.password ?? DEFAULT_DEMO_PASSWORD;
