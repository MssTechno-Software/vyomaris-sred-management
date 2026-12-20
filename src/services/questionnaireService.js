import { QUESTIONS, QUESTION_BY_KEY, isWordQuestionnaire } from '@/config';
import { requireAllowed, requireValid } from '@/data/checks';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { canViewProject, canViewRequirement } from '@/domain/permissions';
import { answerProblem, cleanAnswer } from '@/domain/validation';
import { projectAnswers } from '@/domain/workflow';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

export const QUESTIONNAIRE_TABLES = [...PROJECT_TABLES, 'questionnaireAnswers'];

/** The project, its questionnaire entry, and an answer for every question key ('' when there is none). */
export function loadQuestionnaire({ access, db, views, requireFound }, projectId) {
  const project = requireFound('projects', projectId, 'project');
  requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
  const [entry] = db.list('checklistRequirements', (item) => item.projectId === projectId && isWordQuestionnaire(item)).map(views.requirementWithStage);
  if (!entry || !canViewRequirement(access, project, entry)) {
    throw new ServiceError(ERROR_CODE.NOT_FOUND, 'This questionnaire does not exist, or you do not have access to it.');
  }
  const saved = new Map(db.list('questionnaireAnswers', (row) => row.projectId === projectId).map((row) => [row.questionKey, row.answer]));
  const details = projectAnswers(project, db.get('fiscalYears', project.fiscalYearId));
  return {
    project: views.projectView(access, project),
    requirement: entry,
    answers: Object.fromEntries(QUESTIONS.map(({ key }) => [key, details[key] ?? saved.get(key) ?? ''])),
  };
}

/** Cleans the new texts, and refuses any that cannot be saved. */
function prepare(changes) {
  const answers = Object.fromEntries(Object.entries(changes).map(([key, { answer }]) => [key, answer]));
  requireValid(Object.fromEntries(Object.entries(changes)
    .map(([key]) => [key, QUESTION_BY_KEY[key] ? answerProblem(key, answers) : 'This question is not part of the questionnaire.'])
    .filter(([, problem]) => problem)));
  return Object.fromEntries(Object.entries(changes).map(([key, { was, answer }]) => [key, { was, answer: cleanAnswer(answer) }]));
}

/**
 * Saves the answers together. The database saves all of them or none, so when it refuses without saying which one is
 * wrong, they are saved one by one: an answer it does not accept must never hold back the others.
 */
async function saveTogetherOrApart(projectId, answers) {
  const send = (some) => rpc('save_questionnaire_answers', { p_project_id: projectId, p_answers: some });
  const isUnexplained = (error) => error.code === ERROR_CODE.VALIDATION && !Object.keys(error.fields ?? {}).length;
  try {
    return { ...await send(answers), refused: {} };
  } catch (error) {
    if (!isUnexplained(error)) throw error;
  }
  const result = { saved: {}, conflicts: {}, refused: {} };
  for (const [key, change] of Object.entries(answers)) {
    try {
      const { saved, conflicts } = await send({ [key]: change });
      Object.assign(result.saved, saved);
      Object.assign(result.conflicts, conflicts);
    } catch (error) {
      if (error.code !== ERROR_CODE.VALIDATION) throw error;
      result.refused[key] = error.fields?.[key] ?? error.message;
    }
  }
  return result;
}

export const questionnaireService = {
  getQuestionnaire: readAction(QUESTIONNAIRE_TABLES, loadQuestionnaire, (projectId) => projectId),

  /**
   * Saves some answers. Each change also says what the answer `was` when it was read, so nobody overwrites an answer
   * they have not seen: those come back under `conflicts` and stay as they are.
   * @param {Record<string, {was:string, answer:string}>} changes by question key
   * @returns envelope of {saved: Record<string, string>, conflicts: Record<string, {answer:string, editedBy:string|null}>,
   *   refused: Record<string, string>}, the last with the reason the database gave
   */
  saveAnswers: writeAction(async (projectId, changes) => ok(await saveTogetherOrApart(projectId, prepare(changes)))),
};
