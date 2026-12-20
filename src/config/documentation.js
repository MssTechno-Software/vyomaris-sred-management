/**
 * The five SR&ED stages and the default checklist. The stages are also the Kanban columns.
 *
 * Source: the final development prompt in "SR&ED Application Prompt.pdf" (sections 3, 10 and 11).
 * Item numbering is the original: items 5 and 7 stay removed, and there is no item 11.
 * That prompt names SRED_Final_Checklist.pdf as the authority and says some items have further
 * "applicable supporting records" there. That file was not available, so nothing was guessed:
 * add those records here once it is.
 *
 * isRequired: false     "where applicable" in the source
 * isConfidential: true  hidden from people without access to client agreements and financial records
 * isLink: true          normally answered with a web address
 */
export const STAGE = Object.freeze({
  ONBOARDING: 'clientOnboarding',
  PLANNING: 'baPlanning',
  ARCHITECTURE: 'technicalArchitecture',
  DEVELOPMENT: 'applicationDevelopment',
  CLOSURE: 'deploymentClosure',
});

const required = (title, extra) => ({ title, isRequired: true, ...extra });
const applicable = (title, extra) => ({ title, isRequired: false, ...extra });
const confidential = (requirements) => requirements.map((item) => ({ ...item, isConfidential: true }));

export const DOCUMENTATION_STAGES = [
  {
    key: STAGE.ONBOARDING, position: 1, label: 'Client Onboarding', folder: '01 Client Onboarding',
    items: [
      { number: 1, title: 'Client Information', requirements: confidential([required('Client information')]) },
      {
        number: 2, title: 'Agreements',
        requirements: confidential([
          required('Signed Memorandum of Understanding (MOU)'),
          required('Statement of Work (SOW)'),
          required('Client Services Agreement (CSA)'),
          applicable('Funding agreements'),
          applicable('Contractor or subcontractor agreements'),
          applicable('Collaboration agreements'),
          applicable('Amendments or change orders'),
        ]),
      },
      {
        number: 3, title: 'Timesheets and Resource Allocation',
        requirements: confidential([
          required('Timesheets and resource allocation'),
          applicable('Financial supporting records'),
        ]),
      },
    ],
  },
  {
    key: STAGE.PLANNING, position: 2, label: 'Business Analysis (BA) and Planning', folder: '02 BA and Planning',
    items: [
      {
        number: 4, title: 'Project Planning Document',
        requirements: [
          required('Project planning document'),
          applicable('Supporting planning records'),
          required('SR&ED Word questionnaire', { isQuestionnaire: true }),
          required('SR&ED Excel workbook', { isQuestionnaire: true }),
        ],
      },
    ],
  },
  {
    key: STAGE.ARCHITECTURE, position: 3, label: 'Technical Architecture and Design', folder: '03 Technical Architecture and Design',
    items: [
      {
        number: 6, title: 'System Architecture and Design Documentation',
        requirements: [
          required('System architecture diagram'),
          required('High-Level Design (HLD)'),
          required('Low-Level Design (LLD)'),
          required('Data flow diagram'),
          required('Database schema and Entity Relationship Diagram (ERD)'),
          required('API and integration architecture'),
          applicable('Technical discussion notes or meeting minutes'),
        ],
      },
    ],
  },
  {
    key: STAGE.DEVELOPMENT, position: 4, label: 'Application Development', folder: '04 Application Development',
    items: [
      {
        number: 8, title: 'Source Code and Development Records',
        requirements: [
          required('GitHub repository link', { isLink: true }),
          required('Source code and version history'),
          required('Git commit history'),
          required('Jira development tickets'),
          required('README'),
          required('Debugging or error logs'),
          required('CI/CD execution logs'),
          required('Experimental code and unsuccessful implementations'),
        ],
      },
      {
        number: 9, title: 'Testing and Validation Records',
        requirements: [
          required('Test cases'),
          required('Test data and datasets'),
          required('Test execution logs, results and analysis'),
          required('Performance benchmarking reports'),
          required('Failed attempts and observations'),
          required('Before-and-after performance comparisons'),
          required('Technical findings and conclusions'),
        ],
      },
    ],
  },
  {
    key: STAGE.CLOSURE, position: 5, label: 'Deployment and Project Closure', folder: '05 Deployment and Project Closure',
    items: [
      {
        number: 10, title: 'Deployment and Demonstration Records',
        requirements: [
          required('UAT deployment link', { isLink: true }),
          required('Production deployment link', { isLink: true }),
          required('Deployment history'),
          required('Release notes'),
          required('Client UAT feedback and sign-off'),
        ],
      },
    ],
  },
];
/**
 * Item 1's own entry is answered with boxes, not files. Entries added by hand always get a later position,
 * and a title can be edited, so the position is what identifies it.
 */
export const isClientInformation = ({ itemNumber, position }) => itemNumber === 1 && position === 1;

export const STAGE_BY_KEY = Object.fromEntries(DOCUMENTATION_STAGES.map((stage) => [stage.key, stage]));
export const ITEM_BY_NUMBER = Object.fromEntries(
  DOCUMENTATION_STAGES.flatMap((stage) => stage.items).map((item) => [item.number, item]),
);

/**
 * Headings, questions and subquestions of the Item 4 questionnaire, in this shape:
 *   { heading: string, questions: { text: string, subquestions?: string[] }[] }
 * Left empty on purpose: the wording exists only in SRED_Final_Checklist.pdf.
 */
export const QUESTIONNAIRE = [];
export const QUESTIONNAIRE_SOURCE = 'SRED_Final_Checklist.pdf';

export const UPLOAD_RULES = Object.freeze({
  maxSizeBytes: 200 * 1024 * 1024,
  extensions: [
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'md', 'log', 'json', 'xml', 'yml', 'yaml', 'sql', 'ppt', 'pptx',
    'zip', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'mov', 'webm', 'drawio', 'vsdx',
  ],
});
