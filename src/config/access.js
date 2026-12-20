/** What one employee may do on one project: per documentation stage, and on the project itself. */
import { PERMISSION as P } from './permissions';
import { STAGE } from './documentation';

export const STAGE_ACTION = Object.freeze({
  VIEW: 'view', UPLOAD: 'upload', EDIT: 'edit', DOWNLOAD: 'download', DELETE: 'delete', REVIEW: 'review',
});
export const STAGE_ACTIONS = [
  { id: STAGE_ACTION.VIEW, label: 'View' },
  { id: STAGE_ACTION.UPLOAD, label: 'Upload' },
  { id: STAGE_ACTION.EDIT, label: 'Edit' },
  { id: STAGE_ACTION.DOWNLOAD, label: 'Download' },
  { id: STAGE_ACTION.DELETE, label: 'Delete' },
  { id: STAGE_ACTION.REVIEW, label: 'Review' },
];

export const PROJECT_ACTION = Object.freeze({
  EDIT_PROJECT: 'editProject', VIEW_NOTES: 'viewNotes', ADD_NOTES: 'addNotes',
  VIEW_QUESTIONNAIRE: 'viewQuestionnaire', UPLOAD_QUESTIONNAIRE: 'uploadQuestionnaire', CHANGE_STAGE: 'changeStage',
});
export const PROJECT_ACTIONS = [
  { id: PROJECT_ACTION.EDIT_PROJECT, label: 'Edit project information' },
  { id: PROJECT_ACTION.VIEW_NOTES, label: 'View project notes' },
  { id: PROJECT_ACTION.ADD_NOTES, label: 'Add project notes' },
  { id: PROJECT_ACTION.VIEW_QUESTIONNAIRE, label: 'View the SR&ED questionnaire' },
  { id: PROJECT_ACTION.UPLOAD_QUESTIONNAIRE, label: 'Answer the questionnaire and upload its documents' },
  { id: PROJECT_ACTION.CHANGE_STAGE, label: 'Change the Kanban stage' },
];

const CONTRIBUTE = [STAGE_ACTION.VIEW, STAGE_ACTION.UPLOAD, STAGE_ACTION.EDIT, STAGE_ACTION.DOWNLOAD];
const A = PROJECT_ACTION;

/** Starting points for the access form. None of them opens Client Onboarding. */
export const ACCESS_PRESETS = [
  {
    id: 'technical', label: 'Technical employee',
    stagePermissions: { [STAGE.ARCHITECTURE]: CONTRIBUTE, [STAGE.DEVELOPMENT]: CONTRIBUTE, [STAGE.CLOSURE]: CONTRIBUTE },
    projectPermissions: [A.VIEW_NOTES, A.ADD_NOTES],
  },
  {
    id: 'analyst', label: 'Business analyst',
    stagePermissions: { [STAGE.PLANNING]: CONTRIBUTE },
    projectPermissions: [A.VIEW_NOTES, A.ADD_NOTES, A.VIEW_QUESTIONNAIRE, A.UPLOAD_QUESTIONNAIRE],
  },
  {
    id: 'viewer', label: 'View only',
    stagePermissions: {
      [STAGE.PLANNING]: [STAGE_ACTION.VIEW], [STAGE.ARCHITECTURE]: [STAGE_ACTION.VIEW],
      [STAGE.DEVELOPMENT]: [STAGE_ACTION.VIEW], [STAGE.CLOSURE]: [STAGE_ACTION.VIEW],
    },
    projectPermissions: [],
  },
];
export const ACCESS_PRESET_BY_ID = Object.fromEntries(ACCESS_PRESETS.map((preset) => [preset.id, preset]));
export const PROJECT_SCOPED_PERMISSIONS = new Set([
  P.PROJECT_EDIT, P.PROJECT_CHANGE_STAGE, P.DOCUMENT_UPLOAD, P.DOCUMENT_DOWNLOAD, P.DOCUMENT_EDIT,
  P.DOCUMENT_REVIEW, P.DOCUMENT_DELETE, P.NOTE_WRITE,
]);
