/**
 * How document states roll up into requirements, stages and projects.
 * Nothing here touches a project's Kanban stage: documentation and stage are independent.
 */
import { DOCUMENT_STATUS, REQUIREMENT_STATUS as STATUS } from '@/config';
import { daysUntil } from '@/lib/dates';

/** Item 1's boxes that are still empty, by field name. A claim preparer is optional, and one way to reach the contact is enough. */
export function missingClientInformation(client, fiscalYear) {
  const values = { ...client, label: fiscalYear?.label, startDate: fiscalYear?.startDate, endDate: fiscalYear?.endDate };
  const missing = ['name', 'businessNumber', 'label', 'startDate', 'endDate', 'contactName'].filter((field) => !values[field]);
  return values.contactEmail || values.contactPhone ? missing : [...missing, 'contactEmail'];
}

/** `isInformationComplete` applies to the entry answered with boxes. Files added to it earlier still decide its status. */
export function requirementStatus(requirement, documents, isInformationComplete = false) {
  if (requirement.isNotApplicable) return STATUS.NOT_APPLICABLE;
  if (!documents.length) return isInformationComplete ? STATUS.REVIEWED : STATUS.PENDING;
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

/** PRJ-0001, PRJ-0002 and so on: one above the highest number in use. */
export function nextProjectCode(codes) {
  const numbers = codes.map((code) => Number(/^PRJ-(\d+)$/i.exec(code)?.[1] ?? 0));
  return `PRJ-${String(Math.max(0, ...numbers) + 1).padStart(4, '0')}`;
}
