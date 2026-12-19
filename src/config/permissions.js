import { ROLE } from './roles';

export const PERMISSION = Object.freeze({
  CLIENT_VIEW: 'client.view',
  CLIENT_CONFIDENTIAL: 'client.confidential',
  CLIENT_MANAGE: 'client.manage',
  CLIENT_DELETE: 'client.delete',
  FISCAL_YEAR_MANAGE: 'fiscalYear.manage',
  IDEA_VIEW: 'idea.view',
  IDEA_SUBMIT: 'idea.submit',
  IDEA_DECIDE: 'idea.decide',
  PROJECT_VIEW_ALL: 'project.viewAll',
  PROJECT_VIEW_ASSIGNED: 'project.viewAssigned',
  PROJECT_CREATE: 'project.create',
  PROJECT_EDIT: 'project.edit',
  PROJECT_EDIT_ID: 'project.editId',
  PROJECT_CHANGE_STAGE: 'project.changeStage',
  PROJECT_ASSIGN: 'project.assign',
  DOCUMENT_UPLOAD: 'document.upload',
  DOCUMENT_DOWNLOAD: 'document.download',
  DOCUMENT_EDIT: 'document.edit',
  DOCUMENT_REVIEW: 'document.review',
  DOCUMENT_DELETE: 'document.delete',
  DOCUMENT_HISTORY: 'document.history',
  NOTE_WRITE: 'note.write',
  ACTIVITY_VIEW: 'activity.view',
  EMPLOYEE_VIEW: 'employee.view',
  EMPLOYEE_MANAGE: 'employee.manage',
  PERMISSION_MANAGE: 'permission.manage',
});

const P = PERMISSION;

/** @type {import('@/models').Permission[]} */
export const PERMISSIONS = [
  { id: P.CLIENT_VIEW, group: 'Clients', label: 'View client profiles' },
  { id: P.CLIENT_CONFIDENTIAL, group: 'Clients', label: 'View agreements and financial records' },
  { id: P.CLIENT_MANAGE, group: 'Clients', label: 'Add and edit clients and their documents' },
  { id: P.CLIENT_DELETE, group: 'Clients', label: 'Delete clients' },
  { id: P.FISCAL_YEAR_MANAGE, group: 'Clients', label: 'Add and edit fiscal years' },
  { id: P.IDEA_VIEW, group: 'Project ideas', label: 'View project ideas' },
  { id: P.IDEA_SUBMIT, group: 'Project ideas', label: 'Add and edit project ideas' },
  { id: P.IDEA_DECIDE, group: 'Project ideas', label: 'Approve, reject and convert ideas' },
  { id: P.PROJECT_VIEW_ALL, group: 'Projects', label: 'View every project' },
  { id: P.PROJECT_VIEW_ASSIGNED, group: 'Projects', label: 'View managed and assigned projects' },
  { id: P.PROJECT_CREATE, group: 'Projects', label: 'Create projects' },
  { id: P.PROJECT_EDIT, group: 'Projects', label: 'Edit project information and checklist' },
  { id: P.PROJECT_EDIT_ID, group: 'Projects', label: 'Change project IDs' },
  { id: P.PROJECT_CHANGE_STAGE, group: 'Projects', label: 'Move projects between stages' },
  { id: P.PROJECT_ASSIGN, group: 'Projects', label: 'Assign people and set their access' },
  { id: P.DOCUMENT_UPLOAD, group: 'Documents', label: 'Upload and replace documents' },
  { id: P.DOCUMENT_DOWNLOAD, group: 'Documents', label: 'Preview and download documents' },
  { id: P.DOCUMENT_EDIT, group: 'Documents', label: 'Rename and describe documents' },
  { id: P.DOCUMENT_REVIEW, group: 'Documents', label: 'Review documents and set statuses' },
  { id: P.DOCUMENT_DELETE, group: 'Documents', label: 'Delete documents' },
  { id: P.DOCUMENT_HISTORY, group: 'Documents', label: 'View document history' },
  { id: P.NOTE_WRITE, group: 'Workspace', label: 'Write notes and comments' },
  { id: P.ACTIVITY_VIEW, group: 'Workspace', label: 'View activity history' },
  { id: P.EMPLOYEE_VIEW, group: 'People', label: 'View employees' },
  { id: P.EMPLOYEE_MANAGE, group: 'People', label: 'Add and edit employees' },
  { id: P.PERMISSION_MANAGE, group: 'People', label: 'Change role permissions' },
];

/**
 * Role permissions are a ceiling. Inside a project, people who cannot view every project also need
 * the matching grant on their assignment: see config/access.js and domain/permissions.js.
 */
export const DEFAULT_ROLE_PERMISSIONS = {
  [ROLE.ADMIN]: PERMISSIONS.map((permission) => permission.id),
  [ROLE.MANAGER]: [
    P.PROJECT_VIEW_ASSIGNED, P.PROJECT_EDIT, P.PROJECT_CHANGE_STAGE, P.DOCUMENT_UPLOAD, P.DOCUMENT_DOWNLOAD,
    P.DOCUMENT_EDIT, P.DOCUMENT_REVIEW, P.DOCUMENT_DELETE, P.NOTE_WRITE, P.ACTIVITY_VIEW,
  ],
  [ROLE.EMPLOYEE]: [
    P.PROJECT_VIEW_ASSIGNED, P.PROJECT_EDIT, P.PROJECT_CHANGE_STAGE, P.DOCUMENT_UPLOAD, P.DOCUMENT_DOWNLOAD,
    P.DOCUMENT_EDIT, P.DOCUMENT_REVIEW, P.DOCUMENT_DELETE, P.NOTE_WRITE,
  ],
};

/** Grants that cannot be switched off, so an administrator can never lock everyone out. */
const LOCKED_GRANTS = [{ roleId: ROLE.ADMIN, permissionId: P.PERMISSION_MANAGE }];
export const isLockedGrant = (roleId, permissionId) =>
  LOCKED_GRANTS.some((grant) => grant.roleId === roleId && grant.permissionId === permissionId);

/** Grants that cannot be switched on. The database refuses them too. */
export const isBlockedGrant = (roleId, permissionId) =>
  (roleId === ROLE.EMPLOYEE && permissionId === P.PROJECT_VIEW_ALL) || (roleId !== ROLE.ADMIN && permissionId === P.PERMISSION_MANAGE);
