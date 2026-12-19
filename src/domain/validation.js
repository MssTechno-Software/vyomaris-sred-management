/** Input rules. Each validator returns {field: message}; an empty object means valid. */
import { UPLOAD_RULES } from '@/config';
import { fileExtension, formatBytes } from '@/lib/format';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PROJECT_CODE = /^[A-Z0-9][A-Z0-9-]{2,19}$/i;
const blank = (value) => !String(value ?? '').trim();
/** Each check is [field, hasFailed, message]. */
const collect = (checks) =>
  Object.fromEntries(checks.filter(([, failed]) => failed).map(([field, , message]) => [field, message]));

export const validateLogin = (d) => collect([
  ['email', blank(d.email), 'Enter your email address.'],
  ['password', blank(d.password), 'Enter your password.'],
]);
export const validatePasswordReset = (d) => collect([['email', !EMAIL.test(d.email ?? ''), 'Enter a valid email, like name@company.com.']]);
export const validateNewPassword = (d) => collect([
  ['password', String(d.password ?? '').length < 12, 'Use at least 12 characters.'],
  ['confirmation', d.password !== d.confirmation, 'The two passwords are different.'],
]);
export const validateClient = (d) => collect([
  ['name', blank(d.name), 'Enter the legal company name.'],
  ['contactEmail', !blank(d.contactEmail) && !EMAIL.test(d.contactEmail), 'Enter a valid email, like name@company.com.'],
]);
export const validateFiscalYear = (d) => collect([
  ['label', blank(d.label), 'Enter a label, like FY 2026.'],
  ['startDate', blank(d.startDate), 'Choose a start date.'],
  ['endDate', blank(d.endDate) || d.endDate <= d.startDate, 'Choose an end date after the start date.'],
]);
export const validateProject = (d) => collect([
  ['name', blank(d.name), 'Enter the project name.'],
  ['code', !blank(d.code) && !PROJECT_CODE.test(d.code.trim()), 'Use 3 to 20 letters, numbers or hyphens, like PRJ-0001.'],
  ['clientId', blank(d.clientId), 'Choose a client.'],
  ['fiscalYearId', blank(d.fiscalYearId), 'Choose a fiscal year.'],
  ['managerId', blank(d.managerId), 'Choose a manager.'],
  ['startDate', blank(d.startDate), 'Choose a start date.'],
  ['dueDate', !blank(d.dueDate) && d.dueDate <= d.startDate, 'Choose a date after the start date.'],
  ['completedDate', !blank(d.completedDate) && d.completedDate < d.startDate, 'Choose a date on or after the start date.'],
]);
export const validateIdea = (d) => collect([
  ['title', blank(d.title), 'Enter the idea name.'],
  ['description', blank(d.description), 'Describe the idea in a sentence or two.'],
]);
export const validateEmployee = (d) => collect([
  ['name', blank(d.name), 'Enter their full name.'],
  ['email', !EMAIL.test(d.email ?? ''), 'Enter a valid email, like name@company.com.'],
  ['jobTitle', blank(d.jobTitle), 'Enter a role or designation.'],
  ['roleId', blank(d.roleId), 'Choose an access role.'],
]);
export const validateRequirement = (d) => collect([['title', blank(d.title), 'Enter what needs to be collected.']]);
export const validateNote = (d) => collect([['body', blank(d.body), 'Write something first.']]);
export const validateDocument = (d) => collect([['name', blank(d.name), 'Enter a document name.']]);
export const validateReviewComment = (d) => collect([['comment', blank(d.comment), 'Say what needs to change.']]);

/** Only http and https links are accepted, so a stored link can never run code when opened. */
export function validateLink(d) {
  let isWebAddress = false;
  try { isWebAddress = ['http:', 'https:'].includes(new URL(d.url).protocol); } catch { /* not a URL */ }
  return collect([
    ['url', !isWebAddress, 'Enter a full web address, starting with https://.'],
    ['name', blank(d.name), 'Enter a name for this link.'],
  ]);
}

/** @returns {string|null} a problem with the file, or null. */
export function fileProblem(file) {
  if (!UPLOAD_RULES.extensions.includes(fileExtension(file.name))) {
    return `${file.name} is not a supported file type.`;
  }
  if (file.size > UPLOAD_RULES.maxSizeBytes) {
    return `${file.name} is larger than ${formatBytes(UPLOAD_RULES.maxSizeBytes)}.`;
  }
  return file.size === 0 ? `${file.name} is empty.` : null;
}
