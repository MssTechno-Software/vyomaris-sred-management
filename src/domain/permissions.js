/**
 * The only place permission rules live. The interface and the services both call these functions.
 *
 * This decides what the interface offers. It is not security: anyone can alter code running
 * in their own browser, so a backend must check every one of these rules again by itself.
 *
 * Two layers decide access inside a project:
 *   1. The role permission is the ceiling.
 *   2. People who cannot view every project also need a grant on their assignment. The project's
 *      manager holds every grant, except that confidential records always need their own permission.
 */
import { NOTE_VISIBILITY, PERMISSION as P, PROJECT_ACTION, STAGE_ACTION } from '@/config';

/** @param {import('@/models').Access|null} access */
export const hasPermission = (access, permission) => Boolean(access?.permissions.includes(permission));

const seesEverything = (access) => hasPermission(access, P.PROJECT_VIEW_ALL);
const assignmentFor = (access, project) =>
  access?.assignments.find((assignment) => assignment.projectId === project?.id);

const grantsStage = (access, project, stageKey, action) => {
  if (seesEverything(access)) return true;
  const assignment = assignmentFor(access, project);
  return Boolean(assignment?.isManager || assignment?.stagePermissions[stageKey]?.includes(action));
};
const grantsProject = (access, project, action) => {
  if (seesEverything(access)) return true;
  const assignment = assignmentFor(access, project);
  return Boolean(assignment?.isManager || assignment?.projectPermissions.includes(action));
};

/* Projects */
export const canViewProject = (access, project) =>
  seesEverything(access) || (hasPermission(access, P.PROJECT_VIEW_ASSIGNED) && Boolean(assignmentFor(access, project)));
const projectRule = (permission, action) => (access, project) =>
  canViewProject(access, project) && hasPermission(access, permission) && grantsProject(access, project, action);

export const canEditProject = projectRule(P.PROJECT_EDIT, PROJECT_ACTION.EDIT_PROJECT);
export const canChangeProjectStage = projectRule(P.PROJECT_CHANGE_STAGE, PROJECT_ACTION.CHANGE_STAGE);
export const canAssignProject = (access, project) =>
  canViewProject(access, project) && hasPermission(access, P.PROJECT_ASSIGN);

/* Clients and ideas */
export const canViewClient = (access, client) => hasPermission(access, P.CLIENT_VIEW)
  && (seesEverything(access) || access.assignments.some((assignment) => assignment.clientId === client?.id));
/** Item 1's boxes are the client and its fiscal year, so they follow the permissions of those two. */
export const canEditClientInformation = (access, project) => canViewClient(access, { id: project.clientId })
  && hasPermission(access, P.CLIENT_MANAGE) && hasPermission(access, P.FISCAL_YEAR_MANAGE);
export const canViewIdea = (access, idea) =>
  hasPermission(access, P.IDEA_VIEW) && canViewClient(access, { id: idea?.clientId });

/* Checklist requirements. `requirement` needs stageKey, isConfidential and isQuestionnaire. */
const canViewConfidential = (access, project) =>
  hasPermission(access, P.CLIENT_CONFIDENTIAL) || Boolean(assignmentFor(access, project)?.canViewConfidential);

export function canViewRequirement(access, project, requirement) {
  if (!canViewProject(access, project)) return false;
  if (requirement.isConfidential && !canViewConfidential(access, project)) return false;
  return requirement.isQuestionnaire
    ? grantsProject(access, project, PROJECT_ACTION.VIEW_QUESTIONNAIRE)
    : grantsStage(access, project, requirement.stageKey, STAGE_ACTION.VIEW);
}

/* Notes. `scope` holds whatever the note hangs off: {project, requirement, client, idea}. */
export function canViewNotes(access, { project, requirement, client, idea }) {
  if (requirement) return canViewRequirement(access, project, requirement);
  if (project) return canViewProject(access, project) && grantsProject(access, project, PROJECT_ACTION.VIEW_NOTES);
  if (idea) return canViewIdea(access, idea);
  return canViewClient(access, client);
}
export const canAddNote = (access, scope) => canViewNotes(access, scope) && hasPermission(access, P.NOTE_WRITE)
  && (!scope.project || Boolean(scope.requirement) || grantsProject(access, scope.project, PROJECT_ACTION.ADD_NOTES));
export const canViewNote = (access, note, scope) => canViewNotes(access, scope)
  && (note.visibility !== NOTE_VISIBILITY.PRIVATE || note.authorId === access.user.id || seesEverything(access));
export const canEditNote = (access, note) => hasPermission(access, P.NOTE_WRITE) && note.authorId === access.user.id;
export const canDeleteNote = (access, note) =>
  hasPermission(access, P.NOTE_WRITE) && (note.authorId === access.user.id || seesEverything(access));

/**
 * Everything a person may do with the documents of one owner.
 * @param scope {project, requirement} for checklist documents, or {client}, {idea}, {project}, {note, ...parent}
 */
export function documentAbilities(access, scope) {
  const { project, requirement, client, idea, note } = scope;
  const simple = (view, manage) => ({
    view, download: view && hasPermission(access, P.DOCUMENT_DOWNLOAD), upload: manage, edit: manage, delete: manage,
    review: false, history: view && hasPermission(access, P.DOCUMENT_HISTORY),
  });
  if (note) return simple(canViewNote(access, note, scope), canEditNote(access, note));
  if (requirement) {
    const view = canViewRequirement(access, project, requirement);
    const may = (permission, action) =>
      view && hasPermission(access, permission) && grantsStage(access, project, requirement.stageKey, action);
    return {
      view,
      upload: requirement.isQuestionnaire
        ? view && hasPermission(access, P.DOCUMENT_UPLOAD) && grantsProject(access, project, PROJECT_ACTION.UPLOAD_QUESTIONNAIRE)
        : may(P.DOCUMENT_UPLOAD, STAGE_ACTION.UPLOAD),
      download: may(P.DOCUMENT_DOWNLOAD, STAGE_ACTION.DOWNLOAD),
      edit: may(P.DOCUMENT_EDIT, STAGE_ACTION.EDIT),
      review: may(P.DOCUMENT_REVIEW, STAGE_ACTION.REVIEW),
      delete: may(P.DOCUMENT_DELETE, STAGE_ACTION.DELETE),
      history: view && hasPermission(access, P.DOCUMENT_HISTORY),
    };
  }
  if (idea) return simple(canViewIdea(access, idea), hasPermission(access, P.IDEA_SUBMIT));
  if (client) {
    const view = canViewClient(access, client) && hasPermission(access, P.CLIENT_CONFIDENTIAL);
    return simple(view, view && hasPermission(access, P.CLIENT_MANAGE));
  }
  return simple(canEditProject(access, project), canEditProject(access, project));
}

export const canUploadDocument = (access, project, requirement) => documentAbilities(access, { project, requirement }).upload;
export const canDownloadDocument = (access, project, requirement) => documentAbilities(access, { project, requirement }).download;
export const canReviewDocument = (access, project, requirement) => documentAbilities(access, { project, requirement }).review;
export const canDeleteDocument = (access, project, requirement) => documentAbilities(access, { project, requirement }).delete;
