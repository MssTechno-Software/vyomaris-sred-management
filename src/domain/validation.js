/** Input rules. Each validator returns {field: message}; an empty object means valid. */
import { ANSWER_MAX_LENGTH, QUESTION_BY_KEY, SHORT_ANSWER_MAX_LENGTH, UPLOAD_RULES } from '@/config';
import { fileExtension, formatBytes, plural } from '@/lib/format';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Digits with the usual separators, and an extension after x. */
const PHONE = /^[0-9+(). x/-]+$/i;
const isPhone = (value) => PHONE.test(value.trim()) && value.replace(/\D/g, '').length >= 7;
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
  ['contactPhone', !blank(d.contactPhone) && !isPhone(d.contactPhone), 'Enter a valid phone number, like 416-555-0100.'],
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

/** Keeps line breaks and tabs, and drops what Postgres and Word cannot store: control characters and broken emoji. */
export const cleanAnswer = (text) => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, '').toWellFormed().trim();
/** Words are what white space separates, so several spaces in a row count once. The database counts the same way. */
export const countWords = (text) => text.match(/\S+/g)?.length ?? 0;
const number = (value) => value.toLocaleString('en-CA');
export const isOverWordLimit = (key, text) => countWords(cleanAnswer(text)) > (QUESTION_BY_KEY[key].maxWords ?? Infinity);

/** Two dates that must be in order: [first, second, message]. */
const DATE_ORDER = [
  ['project.taxYearStart', 'project.taxYearEnd', 'The tax year must end after it starts.'],
  ['project.startDate', 'project.completionDate', 'The completion date must be after the project start date.'],
];
function dateProblem(key, answers) {
  const date = answers[key];
  if (!date) return key === 'project.completionDate' ? null : 'Choose a date.';
  if (date < '1900' || date >= '2200') return 'Enter a full date, with a four-digit year.'; // a year that is still being typed
  return DATE_ORDER.find(([first, second]) => (key === first || key === second) && answers[first] && answers[second] && answers[second] < answers[first])?.[2] ?? null;
}

/**
 * @param {Record<string, string>} answers by question key, with the one to check. Dates are also compared with each other.
 * @returns {string|null} a problem with the answer, or null.
 */
export function answerProblem(key, answers) {
  const { type, options, maxWords } = QUESTION_BY_KEY[key];
  const text = cleanAnswer(answers[key]);
  if (type === 'date') return dateProblem(key, answers);
  if (type === 'select') return !text || options.includes(text) ? null : 'Choose one from the list.';
  if (key === 'project.name' && !text) return 'Enter the project name.';
  if (isOverWordLimit(key, text)) {
    const words = countWords(text);
    return `This answer has ${number(words)} words. The limit is ${number(maxWords)}, so remove ${plural(words - maxWords, 'word')} to save it.`;
  }
  const max = type ? SHORT_ANSWER_MAX_LENGTH : ANSWER_MAX_LENGTH;
  const { length } = [...text]; // counts characters the way the database does
  return length > max ? `Use at most ${number(max)} characters. This has ${number(length)}.` : null;
}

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
