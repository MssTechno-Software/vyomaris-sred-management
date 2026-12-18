/** `tone` maps to a visual style in StatusBadge: neutral | info | accent | warning | success | error. */
const byId = (list) => Object.fromEntries(list.map((item) => [item.id, item]));

/** Documentation statuses. They are independent of the project's Kanban stage. */
export const DOCUMENT_STATUS = Object.freeze({
  UPLOADED: 'uploaded', REVIEWED: 'reviewed', REVISION_REQUIRED: 'revisionRequired',
});
export const DOCUMENT_STATUSES = [
  { id: DOCUMENT_STATUS.UPLOADED, label: 'Uploaded', tone: 'info' },
  { id: DOCUMENT_STATUS.REVIEWED, label: 'Reviewed', tone: 'success' },
  { id: DOCUMENT_STATUS.REVISION_REQUIRED, label: 'Revision Required', tone: 'error' },
];
export const DOCUMENT_STATUS_BY_ID = byId(DOCUMENT_STATUSES);

export const REQUIREMENT_STATUS = Object.freeze({
  PENDING: 'pending', ...DOCUMENT_STATUS, NOT_APPLICABLE: 'notApplicable',
});
export const REQUIREMENT_STATUSES = [
  { id: REQUIREMENT_STATUS.PENDING, label: 'Pending', tone: 'neutral' },
  ...DOCUMENT_STATUSES,
  { id: REQUIREMENT_STATUS.NOT_APPLICABLE, label: 'Not Applicable', tone: 'neutral' },
];
export const REQUIREMENT_STATUS_BY_ID = byId(REQUIREMENT_STATUSES);

export const CLIENT_STATUS = Object.freeze({ POTENTIAL: 'potential', ACTIVE: 'active', DONE: 'done', REJECTED: 'rejected' });
export const CLIENT_STATUSES = [
  { id: CLIENT_STATUS.POTENTIAL, label: 'Potential', tone: 'warning' },
  { id: CLIENT_STATUS.ACTIVE, label: 'Active', tone: 'success' },
  { id: CLIENT_STATUS.DONE, label: 'Done', tone: 'info' },
  { id: CLIENT_STATUS.REJECTED, label: 'Rejected', tone: 'neutral' },
];
export const CLIENT_STATUS_BY_ID = byId(CLIENT_STATUSES);

export const IDEA_STATUS = Object.freeze({
  POTENTIAL: 'potential', APPROVED: 'approved', REJECTED: 'rejected', CONVERTED: 'converted',
});
export const IDEA_STATUSES = [
  { id: IDEA_STATUS.POTENTIAL, label: 'Potential', tone: 'warning' },
  { id: IDEA_STATUS.APPROVED, label: 'Approved', tone: 'success' },
  { id: IDEA_STATUS.REJECTED, label: 'Rejected', tone: 'neutral' },
  { id: IDEA_STATUS.CONVERTED, label: 'Converted to Project', tone: 'info' },
];
export const IDEA_STATUS_BY_ID = byId(IDEA_STATUSES);

export const USER_STATUS = Object.freeze({ ACTIVE: 'active', INACTIVE: 'inactive' });
export const USER_STATUSES = [
  { id: USER_STATUS.ACTIVE, label: 'Active', tone: 'success' },
  { id: USER_STATUS.INACTIVE, label: 'Inactive', tone: 'neutral' },
];
export const USER_STATUS_BY_ID = byId(USER_STATUSES);

export const NOTE_VISIBILITY = Object.freeze({ TEAM: 'team', PRIVATE: 'private' });

/** Labels offered when uploading a client-level document. */
export const CLIENT_DOCUMENT_CATEGORIES = [
  'Client information', 'Signed Memorandum of Understanding (MOU)', 'Statement of Work (SOW)',
  'Client Services Agreement (CSA)', 'Funding agreement', 'Contractor or subcontractor agreement',
  'Collaboration agreement', 'Amendment or change order', 'Financial supporting document', 'Other',
];
