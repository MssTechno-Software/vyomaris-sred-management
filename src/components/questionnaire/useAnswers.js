import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { QUESTION_BY_KEY } from '@/config';
import { useToast } from '@/context/ToastContext';
import { answerProblem, cleanAnswer, isOverWordLimit } from '@/domain/validation';
import { ERROR_CODE } from '@/lib/result';
import { questionnaireService } from '@/services';

const SAVE_DELAY = 1500;
const RETRY_DELAY = 10_000;

/** The key of the query that opens the form. Nothing else may refresh it, or it would replace what is being typed. */
export const QUESTIONNAIRE_QUERY = 'questionnaire';

/** Text that could not be saved before the form closed, in memory only, so reopening the form brings it back. */
const unsaved = new Map();
let lastSave = Promise.resolve();

/** Reads the form once a save that is still running, such as the one made on leaving it, has finished. */
export async function readQuestionnaire(projectId) {
  await lastSave;
  return questionnaireService.getQuestionnaire(projectId);
}

const valuesOf = ({ saved, texts }) => ({ ...saved, ...texts });
const isChanged = ({ saved, texts }, key) => key in texts && cleanAnswer(texts[key]) !== cleanAnswer(saved[key]);
const changedKeys = (state) => Object.keys(state.texts).filter((key) => isChanged(state, key));
/** What can be saved now: not the answers that are invalid, refused earlier, or waiting for a decision. */
const savable = (state) => Object.fromEntries(changedKeys(state)
  .filter((key) => !state.conflicts[key] && !answerProblem(key, valuesOf(state)) && state.refused[key]?.text !== cleanAnswer(state.texts[key]))
  .map((key) => [key, { was: state.saved[key], answer: cleanAnswer(state.texts[key]) }]));

/**
 * The answers of one questionnaire, saved while someone types and when they leave.
 * `saved` is what the database holds, `texts` is what was typed. One save runs at a time.
 */
export function useAnswers({ projectId, userId, answers }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const memoryKey = `${userId}/${projectId}`;
  const [state, setState] = useState(() => ({ saved: answers, texts: unsaved.get(memoryKey) ?? {}, conflicts: {}, refused: {}, isSaving: false, error: null, savedAt: null }));
  const live = useRef(state);
  const timer = useRef(null);
  const running = useRef(null);
  const isOpen = useRef(true);

  const update = useCallback((change) => {
    live.current = { ...live.current, ...change(live.current) };
    setState(live.current);
  }, []);

  /** Saves until nothing savable is left. Resolves to whether everything typed is now in the database. */
  const save = useCallback(() => {
    clearTimeout(timer.current);
    const run = async () => {
      for (;;) {
        const changes = savable(live.current);
        if (!Object.keys(changes).length) break;
        update(() => ({ isSaving: true, error: null }));
        const result = await questionnaireService.saveAnswers(projectId, changes);
        const problems = (result.ok ? result.data.refused : result.error.fields) ?? {};
        const refused = Object.fromEntries(Object.keys(changes).filter((key) => problems[key]).map((key) => [key, { text: changes[key].answer, message: problems[key] }]));
        if (result.ok) {
          const { saved, conflicts } = result.data;
          update((current) => ({
            saved: { ...current.saved, ...saved }, conflicts: { ...current.conflicts, ...conflicts }, refused: { ...current.refused, ...refused },
            savedAt: Object.keys(saved).length ? new Date() : current.savedAt,
          }));
          // Project pages show the progress. They load it again when opened, or now when one is already open.
          queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== QUESTIONNAIRE_QUERY && queryKey[0] !== 'access', refetchType: isOpen.current ? 'none' : 'active' });
          continue;
        }
        update((current) => ({ refused: { ...current.refused, ...refused }, error: Object.keys(refused).length ? null : result.error }));
        if (Object.keys(refused).length) continue;
        if (result.error.code === ERROR_CODE.NETWORK && isOpen.current) timer.current = setTimeout(save, RETRY_DELAY);
        break;
      }
      update(() => ({ isSaving: false }));
      return changedKeys(live.current).length === 0;
    };
    running.current ??= run().finally(() => { running.current = null; });
    lastSave = running.current;
    return running.current;
  }, [projectId, queryClient, update]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY);
  }, [save]);

  const setAnswer = (key, text) => {
    // A date may have been refused because of another date, so changing one gives them all another try.
    const isDate = QUESTION_BY_KEY[key].type === 'date';
    update((current) => ({
      texts: { ...current.texts, [key]: text },
      refused: isDate ? Object.fromEntries(Object.entries(current.refused).filter(([name]) => QUESTION_BY_KEY[name].type !== 'date')) : current.refused,
    }));
    schedule();
  };
  /** Settles an answer that somebody else changed too. */
  const resolveConflict = (key, keepMine) => {
    update(({ saved, texts, conflicts: { [key]: { answer: theirs }, ...conflicts } }) => ({
      conflicts, saved: { ...saved, [key]: theirs }, texts: keepMine ? texts : { ...texts, [key]: theirs },
    }));
    return save();
  };

  useEffect(() => {
    isOpen.current = true;
    if (unsaved.delete(memoryKey)) schedule(); // brought back from an earlier visit
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    const onLeave = (event) => { if (changedKeys(live.current).length) event.preventDefault(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      isOpen.current = false;
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
      clearTimeout(timer.current);
      if (!changedKeys(live.current).length) return;
      save().then((isComplete) => {
        if (isComplete || isOpen.current) return;
        unsaved.set(memoryKey, Object.fromEntries(changedKeys(live.current).map((key) => [key, live.current.texts[key]])));
        toast.error('Some questionnaire answers were not saved. Open the questionnaire again before closing this tab.');
      });
    };
  }, [memoryKey, save, schedule, toast]);

  const changed = changedKeys(state);
  const ready = savable(state);
  const values = valuesOf(state);
  return {
    values,
    saved: state.saved,
    conflicts: state.conflicts,
    /** An answer over its word limit is reported even if it was saved before there was a limit. */
    problemOf: (key) => ((key in state.texts || isOverWordLimit(key, values[key])) && answerProblem(key, values))
      || (state.refused[key]?.text === cleanAnswer(state.texts[key] ?? '') && state.refused[key]?.message) || null,
    heldBack: changed.filter((key) => !(key in ready)).length,
    isDirty: changed.length > 0,
    isSaving: state.isSaving,
    error: state.error,
    savedAt: state.savedAt,
    setAnswer, resolveConflict, save,
    /** Which questions hold text that is not in the database, at the moment of the call. */
    unsavedKeys: () => changedKeys(live.current),
  };
}
