/** Fictional demo data. Dates are relative to the day it is created, so the demo never looks stale. */
import {
  ACCESS_PRESET_BY_ID, DEFAULT_ROLE_PERMISSIONS, DOCUMENTATION_STAGES, DOCUMENT_STATUS as DS, NOTE_VISIBILITY, ROLE,
  STAGE, STAGE_BY_KEY, USER_STATUS,
} from '@/config';
import { addDays, today } from '@/lib/dates';

const ago = (days, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();
const row = (id, createdAt, fields) => ({ id, ...fields, createdAt, updatedAt: createdAt });

const USERS = [
  ['usr_ananya', 'Ananya Rao', 'admin@dastra.demo', 'Managing Director', ROLE.ADMIN],
  ['usr_vikram', 'Vikram Shetty', 'manager@dastra.demo', 'SR&ED Manager', ROLE.MANAGER],
  ['usr_meera', 'Meera Iyer', 'meera@dastra.demo', 'SR&ED Manager', ROLE.MANAGER],
  ['usr_arjun', 'Arjun Nair', 'employee@dastra.demo', 'Technical Lead', ROLE.EMPLOYEE],
  ['usr_lakshmi', 'Lakshmi Devi', 'lakshmi@dastra.demo', 'Business Analyst', ROLE.EMPLOYEE],
  ['usr_farhan', 'Farhan Ali', 'farhan@dastra.demo', 'Software Developer', ROLE.EMPLOYEE],
  ['usr_divya', 'Divya Kulkarni', 'divya@dastra.demo', 'QA Analyst', ROLE.EMPLOYEE],
];

/** [id, name, industry, address, contact, status, month the fiscal year starts] */
const CLIENTS = [
  ['cli_harbour', 'Harbourline Dental Inc.', 'Digital health', 'Halifax, Nova Scotia', 'Claire Donovan', 'active', 1],
  ['cli_tamarack', 'Tamarack Robotics Ltd.', 'Industrial automation', 'Waterloo, Ontario', 'Marcus Feld', 'active', 4],
  ['cli_prairie', 'Prairie Signal Analytics Inc.', 'Agricultural technology', 'Saskatoon, Saskatchewan', 'Joanne Whitecap', 'active', 1],
  ['cli_lumen', 'Lumenfield Energy Corp.', 'Energy software', 'Calgary, Alberta', 'Peter Osei', 'active', 7],
  ['cli_sable', 'Sable Finch Software Inc.', 'Recruitment software', 'Toronto, Ontario', 'Natalie Brandt', 'potential', 1],
  ['cli_aurora', 'Aurora Tidal Systems Inc.', 'Marine technology', 'St. John’s, Newfoundland', 'Owen Power', 'done', 4],
  ['cli_kestrel', 'Kestrel Freight Technologies', 'Logistics', 'Winnipeg, Manitoba', 'Dana Kowalski', 'rejected', 1],
];

/**
 * reviewed / uploaded / revision: how many checklist entries, in order, are in each state.
 * year: 0 is the current fiscal year, -1 the previous one. team: [userId, access preset].
 */
const PROJECTS = [
  { id: 'prj_dental', name: 'AI Dental Screening', client: 'cli_harbour', year: 0, stage: STAGE.DEVELOPMENT, reviewed: 22, uploaded: 4, revision: 2, due: 41, manager: 'usr_vikram', team: [['usr_arjun', 'technical'], ['usr_lakshmi', 'analyst']], description: 'Screens patient photographs for possible dental abnormalities before a clinic visit.', uncertainties: 'Whether a model can stay accurate on uncontrolled phone photographs with poor lighting.' },
  { id: 'prj_triage', name: 'Appointment Triage Engine', client: 'cli_harbour', year: 0, stage: STAGE.PLANNING, reviewed: 9, uploaded: 2, revision: 0, due: 96, manager: 'usr_meera', team: [['usr_lakshmi', 'analyst']], description: 'Orders appointment requests by clinical urgency.', uncertainties: 'How to rank urgency from short, incomplete patient descriptions.' },
  { id: 'prj_grip', name: 'Adaptive Gripper Control', client: 'cli_tamarack', year: 0, stage: STAGE.ARCHITECTURE, reviewed: 14, uploaded: 3, revision: 1, due: 63, manager: 'usr_vikram', team: [['usr_arjun', 'technical'], ['usr_farhan', 'technical']], description: 'Adjusts grip force in real time for parts with unknown surface friction.', uncertainties: 'Whether slip can be predicted within the control loop’s 4 millisecond budget.' },
  { id: 'prj_vision', name: 'Bin Picking Vision System', client: 'cli_tamarack', year: 0, stage: STAGE.CLOSURE, reviewed: 37, uploaded: 2, revision: 0, due: 12, manager: 'usr_meera', team: [['usr_farhan', 'technical'], ['usr_divya', 'technical']], description: 'Finds and picks randomly oriented reflective parts.', uncertainties: 'Depth sensing fails on reflective metal, and no standard method corrected it.' },
  { id: 'prj_soil', name: 'Soil Moisture Forecasting', client: 'cli_prairie', year: 0, stage: STAGE.DEVELOPMENT, reviewed: 19, uploaded: 3, revision: 1, due: -5, manager: 'usr_vikram', team: [['usr_farhan', 'technical'], ['usr_arjun', 'technical']], description: 'Forecasts field-level soil moisture seven days ahead from sparse sensors.', uncertainties: 'Whether forecasts remain stable when most sensors are offline.' },
  { id: 'prj_yield', name: 'Yield Anomaly Detection', client: 'cli_prairie', year: 0, stage: STAGE.ONBOARDING, reviewed: 2, uploaded: 2, revision: 0, due: 140, manager: 'usr_meera', team: [['usr_divya', 'viewer']], description: 'Flags unusual crop growth from satellite images.', uncertainties: 'Separating disease from cloud shadow in low-resolution images.' },
  { id: 'prj_grid', name: 'Microgrid Load Balancing', client: 'cli_lumen', year: 0, stage: STAGE.ARCHITECTURE, reviewed: 13, uploaded: 2, revision: 0, due: 74, manager: 'usr_vikram', team: [['usr_farhan', 'technical'], ['usr_lakshmi', 'analyst']], description: 'Balances rural microgrids without a central controller.', uncertainties: 'Whether independent controllers converge when messages arrive late.' },
  { id: 'prj_battery', name: 'Battery Degradation Model', client: 'cli_lumen', year: 0, stage: STAGE.PLANNING, reviewed: 10, uploaded: 1, revision: 1, due: 88, manager: 'usr_meera', team: [['usr_lakshmi', 'analyst']], description: 'Predicts battery health from field data instead of laboratory cycles.', uncertainties: 'Field data has no ground truth for capacity.' },
  { id: 'prj_vision25', name: 'Bin Picking Vision System', client: 'cli_tamarack', year: -1, stage: STAGE.CLOSURE, reviewed: 41, uploaded: 0, revision: 0, due: -250, manager: 'usr_meera', team: [['usr_farhan', 'technical']], description: 'First year of the bin picking work: matte parts only.', uncertainties: 'Pose estimation for overlapping parts.' },
  { id: 'prj_tidal', name: 'Tidal Turbine Monitoring', client: 'cli_aurora', year: -1, stage: STAGE.CLOSURE, reviewed: 41, uploaded: 0, revision: 0, due: -300, manager: 'usr_vikram', team: [['usr_divya', 'technical']], description: 'Detects blade damage from vibration data underwater.', uncertainties: 'Separating blade damage from current turbulence.' },
];
const CONTINUES = { prj_vision: 'prj_vision25' };

const IDEAS = [
  { id: 'idea_gum', client: 'cli_harbour', title: 'Gum Health Tracking', status: 'potential', days: 4, description: 'Compare photographs taken months apart to track gum recession.', uncertainties: 'Aligning two phone photographs of the same tooth taken from different angles.', research: 'Landmark matching, 3D reconstruction from a few images.' },
  { id: 'idea_glove', client: 'cli_tamarack', title: 'Glove-Based Robot Teaching', status: 'approved', days: 16, description: 'Teach a robot a new task by demonstrating it with a sensor glove.', uncertainties: 'Mapping human hand motion to a gripper with fewer joints.', research: 'Imitation learning with partial observations.' },
  { id: 'idea_match', client: 'cli_sable', title: 'Explainable Candidate Matching', status: 'potential', days: 7, description: 'Explain in plain language why a candidate matches a role.', uncertainties: 'Keeping explanations faithful to how the model actually decided.', research: 'Attribution methods, constrained generation.' },
  { id: 'idea_chat', client: 'cli_lumen', title: 'Customer Support Chatbot', status: 'rejected', days: 30, description: 'A chatbot for billing questions.', uncertainties: 'None found. Standard tools already solve this.', research: '' },
];

/** [entityType, entityId, author, body, visibility, pinned, days ago] */
const NOTES = [
  ['project', 'prj_dental', 'usr_vikram', 'The March accuracy drop is a **failed attempt worth documenting**. Keep both result sets:\n- before the lighting correction\n- after the lighting correction', 'team', true, 2],
  ['project', 'prj_dental', 'usr_ananya', 'Claire asked us to confirm scope before the next invoice.', 'private', false, 3],
  ['project', 'prj_grip', 'usr_arjun', 'The low-level design still describes the old controller. A new version is on its way.', 'team', false, 1],
  ['project', 'prj_soil', 'usr_farhan', 'Two test logs came from the 2025 season. Please confirm which fiscal year they belong to.', 'team', false, 5],
  ['client', 'cli_harbour', 'usr_ananya', 'Claire prefers a call to email. **Fridays do not work.**', 'team', true, 9],
  ['client', 'cli_sable', 'usr_ananya', 'First call went well. They will send a project list next week.', 'team', false, 6],
  ['idea', 'idea_glove', 'usr_ananya', 'Marcus can share recordings from two internal prototypes.', 'team', false, 12],
];

const CLIENT_DOCUMENTS = [
  ['Client information', 'Client information sheet', 'pdf'],
  ['Signed Memorandum of Understanding (MOU)', 'Signed MOU', 'pdf'],
  ['Client Services Agreement (CSA)', 'Client Services Agreement', 'pdf'],
];
const MIME = {
  pdf: 'application/pdf', zip: 'application/zip', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const EXTENSION_BY_TITLE = {
  'SR&ED Word questionnaire': 'docx', 'SR&ED Excel workbook': 'xlsx', 'Timesheets and resource allocation': 'xlsx',
  'Source code and version history': 'zip', 'Git commit history': 'txt', 'Jira development tickets': 'csv', README: 'md',
  'Debugging or error logs': 'txt', 'CI/CD execution logs': 'txt', 'Experimental code and unsuccessful implementations': 'zip',
  'Test cases': 'xlsx', 'Test data and datasets': 'csv', 'Release notes': 'md',
};
const REVISION_COMMENTS = [
  'Dates are missing. Add the date of each record and upload again.',
  'This describes the final version only. Include the earlier attempts as well.',
];
const slugify = (text) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export function createSeed() {
  const now = today();
  const [year, month] = now.split('-').map(Number);
  const tables = {
    users: USERS.map(([id, name, email, jobTitle, roleId], i) =>
      row(id, ago(400 - i * 20), { name, email, phone: `902-555-010${i}`, jobTitle, roleId, status: USER_STATUS.ACTIVE })),
    rolePermissions: Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([roleId, ids]) =>
      ids.map((permissionId) => row(`${roleId}:${permissionId}`, ago(400), { roleId, permissionId }))),
    clients: [], fiscalYears: [], projects: [], documentationStages: [], checklistRequirements: [], documents: [],
    documentVersions: [], employeeAssignments: [], activityLogs: [],
    projectIdeas: IDEAS.map((idea) => row(idea.id, ago(idea.days), {
      clientId: idea.client, submittedById: 'usr_ananya', title: idea.title, description: idea.description,
      uncertainties: idea.uncertainties, researchPossibilities: idea.research, status: idea.status, projectId: null,
      decidedById: idea.status === 'potential' ? null : 'usr_ananya', decidedAt: idea.status === 'potential' ? null : ago(idea.days - 1),
    })),
    notes: NOTES.map(([entityType, entityId, authorId, body, visibility, isPinned, days], i) => row(`note_${i + 1}`, ago(days), {
      entityType, entityId, projectId: entityType === 'project' ? entityId : null, authorId, body,
      visibility: visibility === 'private' ? NOTE_VISIBILITY.PRIVATE : NOTE_VISIBILITY.TEAM, isPinned, editedAt: null,
    })),
  };

  const addDocument = (id, createdAt, owner, { name, extension, uploadedById, versions = 1, url = null, size = 420_000, ...fields }) => {
    for (let v = 1; v <= versions; v += 1) {
      tables.documentVersions.push(row(`ver_${id}_${v}`, versions === v ? createdAt : new Date(new Date(createdAt) - (versions - v) * 5 * 86_400_000).toISOString(), {
        documentId: id, versionNumber: v, fileName: url ? name : `${slugify(name)}${v > 1 ? `-v${v}` : ''}.${extension}`,
        mimeType: MIME[extension] ?? '', sizeBytes: url ? 0 : size + v * 37_000, storageKey: url ? null : `sample/${id}/${v}`, url, uploadedById,
      }));
    }
    tables.documents.push(row(id, createdAt, {
      clientId: null, projectId: null, sourceDocumentId: null, kind: url ? 'link' : 'file', category: '', name, description: '',
      status: DS.UPLOADED, currentVersionId: `ver_${id}_${versions}`, reviewComment: '', reviewedById: null, reviewedAt: null, ...owner, ...fields,
    }));
  };

  const yearIds = {};
  CLIENTS.forEach(([id, name, industry, address, contactName, status, startMonth], i) => {
    const slug = id.slice(4);
    tables.clients.push(row(id, ago(380 - i * 45), {
      name, businessNumber: `00000 000${i + 1} RC0001`, industry, address, contactName, status, claimPreparer: i === 0 ? 'Harbour Tax Advisors' : '',
      contactEmail: `${contactName.split(' ')[0].toLowerCase()}@${slug}.example`, contactPhone: `416-555-010${i}`,
    }));
    const start = month >= startMonth ? year : year - 1;
    yearIds[id] = [0, -1].map((offset) => {
      const from = `${start + offset}-${String(startMonth).padStart(2, '0')}-01`;
      const to = addDays(`${start + offset + 1}-${String(startMonth).padStart(2, '0')}-01`, -1);
      const fiscalYear = row(`fy_${slug}_${start + offset}`, ago(260), { clientId: id, label: `FY ${to.slice(0, 4)}`, startDate: from, endDate: to });
      tables.fiscalYears.push(fiscalYear);
      return fiscalYear.id;
    });
    if (status === 'active' || status === 'done') CLIENT_DOCUMENTS.forEach(([category, documentName, extension], n) =>
      addDocument(`doc_${slug}_${n}`, ago(200 - i * 10 + n), { entityType: 'client', entityId: id, clientId: id }, { name: documentName, extension, category, uploadedById: 'usr_ananya', size: 210_000 + n * 90_000 }));
  });

  const log = (createdAt, actorId, action, project, summary, requirementId = null) =>
    tables.activityLogs.push(row(`act_${tables.activityLogs.length + 1}`, createdAt, {
      actorId, action, entityType: 'project', entityId: project.id, clientId: project.client, projectId: project.id, requirementId, summary,
    }));

  /** Previous-year projects are the oldest, so they get the lowest project IDs. */
  const codeOrder = [...PROJECTS].sort((a, b) => a.year - b.year).map((project) => project.id);
  PROJECTS.forEach((p, projectIndex) => {
    const key = p.id.slice(4);
    const dueDate = addDays(now, p.due);
    const isPast = p.year < 0;
    tables.projects.push(row(p.id, ago(isPast ? 420 : 120 - projectIndex * 4), {
      code: `PRJ-${String(codeOrder.indexOf(p.id) + 1).padStart(4, '0')}`, clientId: p.client,
      fiscalYearId: yearIds[p.client][isPast ? 1 : 0], managerId: p.manager, name: p.name, description: p.description,
      objectives: '', uncertainties: p.uncertainties, technologyStack: '', proposedSolution: '', identificationCode: '', scienceCode: '',
      stage: p.stage, startDate: addDays(dueDate, -220), dueDate, completedDate: isPast ? dueDate : null,
      continuesProjectId: CONTINUES[p.id] ?? null, ideaId: null,
    }));
    p.team.forEach(([userId, presetId]) => {
      const { stagePermissions, projectPermissions } = ACCESS_PRESET_BY_ID[presetId];
      tables.employeeAssignments.push(row(`asg_${key}_${userId.slice(4)}`, ago(100), { projectId: p.id, userId, stagePermissions, projectPermissions, canViewConfidential: false }));
    });
    if (!isPast) log(ago(6 + projectIndex * 3, 2), p.manager, 'project.stageChanged', p, `moved ${p.name} to ${STAGE_BY_KEY[p.stage].label}`);

    let n = 0;
    let position = 0;
    DOCUMENTATION_STAGES.forEach((stage) => {
      const stageId = `stg_${key}_${stage.key}`;
      tables.documentationStages.push(row(stageId, ago(100), { projectId: p.id, key: stage.key, position: stage.position }));
      const uploaders = p.team.filter(([, presetId]) => ACCESS_PRESET_BY_ID[presetId].stagePermissions[stage.key]?.includes('upload')).map(([userId]) => userId);
      stage.items.forEach((item) => item.requirements.forEach((source) => {
        const index = n++;
        const requirementId = `req_${key}_${index + 1}`;
        const isReviewed = index < p.reviewed;
        const isNotApplicable = !source.isRequired && isReviewed && (index + projectIndex) % 3 !== 0;
        tables.checklistRequirements.push(row(requirementId, ago(100), {
          projectId: p.id, documentationStageId: stageId, itemNumber: item.number, title: source.title, description: '', position: ++position,
          isRequired: source.isRequired, isConfidential: Boolean(source.isConfidential), isQuestionnaire: Boolean(source.isQuestionnaire),
          isLink: Boolean(source.isLink), isNotApplicable,
        }));
        const status = isReviewed ? DS.REVIEWED
          : index < p.reviewed + p.revision ? DS.REVISION_REQUIRED
            : index < p.reviewed + p.revision + p.uploaded ? DS.UPLOADED : null;
        if (!status || isNotApplicable) return;

        const uploadedById = source.isConfidential || !uploaders.length ? p.manager : uploaders[index % uploaders.length];
        const daysAgo = isPast ? 280 : isReviewed ? 70 - index : 1 + (index % 4);
        const isClientInformation = index === 0;
        const wasReviewed = status !== DS.UPLOADED;
        addDocument(`doc_${key}_${index + 1}`, ago(daysAgo, projectIndex), { entityType: 'requirement', entityId: requirementId, clientId: p.client, projectId: p.id }, {
          name: source.title, extension: EXTENSION_BY_TITLE[source.title] ?? 'pdf', uploadedById, status,
          versions: index % 7 === 3 ? 2 : 1, url: source.isLink ? `https://example.com/${slugify(p.name)}/${slugify(source.title)}` : null,
          size: 90_000 + ((index * 7 + projectIndex * 13) % 23) * 64_000,
          sourceDocumentId: isClientInformation ? `doc_${p.client.slice(4)}_0` : null,
          reviewComment: status === DS.REVISION_REQUIRED ? REVISION_COMMENTS[index % 2] : '',
          reviewedById: wasReviewed ? p.manager : null, reviewedAt: wasReviewed ? ago(Math.max(daysAgo - 1, 0), projectIndex) : null,
        });
        if (!isPast && index >= p.reviewed - 1) {
          log(ago(daysAgo, projectIndex), uploadedById, 'document.uploaded', p, `uploaded ${source.title} to ${p.name}`, requirementId);
          if (status === DS.REVISION_REQUIRED) log(ago(daysAgo - 1, projectIndex), p.manager, 'document.revisionRequired', p, `requested a revision of ${source.title} in ${p.name}`, requirementId);
        }
      }));
    });
  });
  return tables;
}
