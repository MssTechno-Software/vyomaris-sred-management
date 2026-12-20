/**
 * The SR&ED Word questionnaire of Item 4, answered in the app and downloaded as a Word document.
 *
 * A question's `key` is what its answer is saved under, so never change one. Keys that start with "project." are details
 * the project or its fiscal year already has (see projectAnswers in domain/workflow.js). The others are also listed in the
 * migrations for questionnaire_answers, which also repeat the word limits. A test fails if they drift apart.
 *
 * type          'text', 'date' or 'select' for a short answer. Left out for a long one
 * maxWords      the most words a long answer may have
 * craLine       the line of the CRA form that the answer is for
 * isOptional    not needed for the questionnaire to be complete
 * documentTitle (section) its heading in the Word document
 * inDocument    (question) false leaves it out of the Word document unless someone chooses it for a download
 */
const LONG = 1000;

export const QUESTIONNAIRE = [
  {
    number: 1,
    title: 'Project Information',
    documentTitle: 'Project Information',
    questions: [
      { key: 'project.name', text: 'What is the project name?', type: 'text' },
      { key: 'project.identificationCode', text: 'What is the project identification number or code, if applicable?', type: 'text', isOptional: true },
      { key: 'project.taxYearStart', text: 'What is the start date of the applicable tax year?', type: 'date' },
      { key: 'project.taxYearEnd', text: 'What is the end date of the applicable tax year?', type: 'date' },
      { key: 'project.startDate', text: 'What is the project start date?', type: 'date' },
      { key: 'project.completionDate', text: 'What is the actual or expected project completion date?', type: 'date' },
      { key: 'claim.previouslyClaimed', text: 'Was this project claimed under SR&ED in a previous tax year?', type: 'select', options: ['Yes', 'No'] },
      {
        key: 'project.scienceCode',
        text: 'Which field of science or technology best describes the attempted advancement, and what is its applicable classification code for statistical reporting?',
        type: 'text',
        guidance: {
          title: 'Field-code selection guidance',
          text: 'Choose the code for the primary field of the technological or scientific advancement attempted. It is used for statistical and resource-management purposes, not to determine SR&ED eligibility. Use CRA instructions applicable to the filing; the classification is being revised.',
          examplesTitle: 'Earlier classification codes (examples only)',
          examples: ['2.02.09 — Software engineering and technology', '2.02.08 — Computer hardware and architecture'],
          note: '“Applicable year” refers to the claim’s tax year. No code is preselected.',
        },
      },
    ],
  },
  {
    number: 2,
    title: 'Main SR&ED Questionnaire',
    documentTitle: 'SR&ED Questionnaire',
    questions: [
      { key: 'project.overview', text: 'Can you provide a brief overview of the project?', maxWords: LONG, inDocument: false },
      { key: 'goal.objectives', text: 'At a high level, what were you looking to develop or improve?', maxWords: LONG, inDocument: false },
      { key: 'challenges.limitations', text: 'What major technical challenges did you encounter when trying to achieve your objective?', maxWords: LONG, inDocument: false },
      { key: 'standardMethods.limitations', text: 'Why did the standard methods and techniques fail to meet your objective?', maxWords: LONG, inDocument: false },
      { key: 'approaches.considered', text: 'What approaches did you work on to overcome these challenges, and what were the outcomes?', maxWords: LONG, inDocument: false },
      { key: 'uncertainties.attempted', text: 'What scientific or technological uncertainties did you attempt to overcome?', maxWords: 350, craLine: 242 },
      { key: 'experiments.performed', text: 'What work did you perform in the tax year to overcome the scientific or technological uncertainties described in line 242?', maxWords: 700, craLine: 244 },
      { key: 'conclusions.advancements', text: 'What scientific or technological advancements did you achieve or attempt to achieve as a result of the work described in line 244?', maxWords: 350, craLine: 246 },
    ],
  },
  {
    number: 3,
    title: 'Optional Technical Investigation Questions',
    documentTitle: 'Optional Technical Investigation',
    questions: [
      { key: 'approaches.hypotheses', text: 'What hypotheses did you formulate, and what was the technical reasoning behind them?' },
      { key: 'experiments.design', text: 'How did you design and conduct your experiments, including the variables, parameters and configurations tested?' },
      { key: 'experiments.baseline', text: 'What baseline performance, evaluation metrics and success criteria did you establish?' },
      { key: 'shortcomings.unsuccessful', text: 'What shortcomings, unsuccessful attempts or unexpected behaviours did you encounter?' },
      { key: 'experiments.influence', text: 'How did your findings influence subsequent experiments, architectural decisions or implementation changes?' },
      { key: 'finalApproach.selected', text: 'What approach did you ultimately settle on, and what evidence supported that decision?' },
      { key: 'conclusions.unresolved', text: 'Which technological uncertainties remain unresolved, and what prevented their resolution?' },
      { key: 'conclusions.state', text: 'What is the current research status, and what further investigation or development is planned?' },
    ].map((question) => ({ ...question, isOptional: true, maxWords: LONG, inDocument: false })),
  },
];

export const QUESTIONS = QUESTIONNAIRE.flatMap(({ questions }) => questions);
/** Whether the Word document always has a question, or only when someone chooses it for a download. */
export const isAlwaysInDocument = ({ inDocument }) => inDocument !== false;
/**
 * What the Word document has: its headings and their questions, numbered from 1 under each. The app numbers them differently.
 * @param {Iterable<string>} chosenKeys the questions to add to those it always has
 */
export function documentSections(chosenKeys = []) {
  const chosen = new Set(chosenKeys);
  return QUESTIONNAIRE
    .map(({ documentTitle, questions }) => ({ title: documentTitle, questions: questions.filter((question) => isAlwaysInDocument(question) || chosen.has(question.key)) }))
    .filter(({ questions }) => questions.length);
}
export const QUESTION_BY_KEY = Object.fromEntries(QUESTIONS.map((item) => [item.key, item]));

/** Kept on the project, so changing one needs permission to edit the project. */
export const isProjectDetail = (key) => key.startsWith('project.');
/** Kept on the fiscal year, which other projects of the client may share. Changing one needs permission to manage fiscal years. */
export const isTaxYearDate = (key) => key === 'project.taxYearStart' || key === 'project.taxYearEnd';

/** The database checks the same limits, in characters. */
export const ANSWER_MAX_LENGTH = 50_000;
export const SHORT_ANSWER_MAX_LENGTH = 300;
