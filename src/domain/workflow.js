/**
 * How document states roll up into requirements, stages and projects.
 * Nothing here touches a project's Kanban stage: documentation and stage are independent.
 */
import { DOCUMENT_STATUS, QUESTIONS, REQUIREMENT_STATUS as STATUS } from '@/config';
import { daysUntil } from '@/lib/dates';
import { isOverWordLimit } from './validation';

/** Item 1's boxes that are still empty, by field name. Only the claim preparer is optional. */
export function missingClientInformation(client, fiscalYear) {
  const values = { ...client, label: fiscalYear?.label, startDate: fiscalYear?.startDate, endDate: fiscalYear?.endDate };
  return ['name', 'businessNumber', 'label', 'startDate', 'endDate', 'contactName', 'contactEmail', 'contactPhone'].filter((field) => !values[field]);
}

/** The questionnaire answers that the project and its fiscal year already hold, by question key. */
export const projectAnswers = (project, fiscalYear) => ({
  'project.name': project.name,
  'project.identificationCode': project.identificationCode,
  'project.taxYearStart': fiscalYear?.startDate ?? '',
  'project.taxYearEnd': fiscalYear?.endDate ?? '',
  'project.startDate': project.startDate,
  'project.completionDate': project.completedDate ?? project.dueDate ?? '',
  'project.scienceCode': project.scienceCode,
  'project.overview': project.description,
});

/** Whether a saved answer counts: there is one, and it keeps to its word limit. */
export const isAnswered = (key, text) => Boolean(text.trim()) && !isOverWordLimit(key, text);

/** Saved answers out of those needed. `answeredKeys` are the questions answered outside the project's own details. */
export function questionnaireProgress(project, fiscalYear, answeredKeys) {
  const answered = new Set(answeredKeys);
  const details = projectAnswers(project, fiscalYear);
  const needed = QUESTIONS.filter((question) => !question.isOptional);
  const done = needed.filter(({ key }) => (key in details ? isAnswered(key, details[key]) : answered.has(key))).length;
  return { done, total: needed.length };
}

/** `isInformationComplete` is for entries answered in the app: the saved answers alone decide it. Leave it out when they are not known. */
export function requirementStatus(requirement, documents, isInformationComplete) {
  if (requirement.isNotApplicable) return STATUS.NOT_APPLICABLE;
  if (isInformationComplete !== undefined) return isInformationComplete ? STATUS.REVIEWED : STATUS.PENDING;
  if (!documents.length) return STATUS.PENDING;
  if (documents.some((doc) => doc.status === DOCUMENT_STATUS.REVISION_REQUIRED)) return STATUS.REVISION_REQUIRED;
  return documents.every((doc) => doc.status === DOCUMENT_STATUS.REVIEWED) ? STATUS.REVIEWED : STATUS.UPLOADED;
}

/** Count requirements by status. Not Applicable items leave the total. */
export function countRequirements(requirements) {
  const counts = { pending: 0, uploaded: 0, reviewed: 0, revisionRequired: 0, total: 0 };
  for (const { status } of requirements) {
    if (status === STATUS.NOT_APPLICABLE) continue;
    counts[status] += 1;
    counts.total += 1;
  }
  return { ...counts, percent: counts.total ? Math.round((counts.reviewed / counts.total) * 100) : 0 };
}

export const isActiveProject = (project) => !project.completedDate;
export const isOverdue = (project) => isActiveProject(project) && Boolean(project.dueDate) && daysUntil(project.dueDate) < 0;
export const isDueSoon = (project) => isActiveProject(project) && Boolean(project.dueDate) && daysUntil(project.dueDate) >= 0 && daysUntil(project.dueDate) <= 14;
export const DUE_FILTERS = [
  { id: 'late', label: 'Past due date', matches: isOverdue },
  { id: 'soon', label: 'Due in two weeks', matches: isDueSoon },
];
export const needsAttention = (project) =>
  isActiveProject(project) && (isOverdue(project) || project.progress.revisionRequired > 0);

/** Waiting on someone to upload, as opposed to waiting on a reviewer. */
export const needsUpload = ({ status }) => status === STATUS.PENDING || status === STATUS.REVISION_REQUIRED;
