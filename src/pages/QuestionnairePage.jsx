import { useParams } from 'react-router-dom';
import { QuestionnaireForm } from '@/components/questionnaire/QuestionnaireForm';
import { QUESTIONNAIRE_QUERY, readQuestionnaire } from '@/components/questionnaire/useAnswers';
import { QueryBoundary } from '@/components/ui/States';
import { useServiceQuery } from '@/hooks/useService';

export function QuestionnairePage() {
  const { projectId } = useParams();
  // Read once each time the page opens. A later refresh must never replace or close a form someone is typing in.
  const query = useServiceQuery([QUESTIONNAIRE_QUERY, projectId], () => readQuestionnaire(projectId), { staleTime: Infinity, gcTime: 0 });
  const form = (data) => <QuestionnaireForm key={projectId} {...data} />;
  return query.data ? form(query.data) : <QueryBoundary query={query} rows={8}>{form}</QueryBoundary>;
}
