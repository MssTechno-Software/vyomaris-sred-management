import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleCheck, CircleDashed, Download, Eye, LoaderCircle, TriangleAlert } from 'lucide-react';
import { PERMISSION, QUESTIONNAIRE, documentSections, isAlwaysInDocument, isProjectDetail, isTaxYearDate } from '@/config';
import { useDownload } from '@/components/documents/useDownload';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/Display';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canDownloadDocument, canEditProject, canUploadDocument, canViewClient, hasPermission } from '@/domain/permissions';
import { isOverWordLimit } from '@/domain/validation';
import { isAnswered } from '@/domain/workflow';
import { useFilters } from '@/hooks/useFilters';
import { plural } from '@/lib/format';
import { downloadService } from '@/services';
import { QuestionField } from './QuestionField';
import { useAnswers } from './useAnswers';

/** Required questions of a section that have a saved answer. In an optional section, all of its questions. */
function countSaved({ questions }, saved) {
  const required = questions.filter((question) => !question.isOptional);
  const counted = required.length ? required : questions;
  return { done: counted.filter(({ key }) => isAnswered(key, saved[key])).length, total: counted.length, isOptional: !required.length };
}

/** The SR&ED questionnaire of one project, one section at a time. */
export function QuestionnaireForm({ project, requirement, answers }) {
  const { access } = useAuth();
  const toast = useToast();
  const download = useDownload();
  const { filters, setFilter } = useFilters();
  const heading = useRef(null);
  const [isDownloading, setIsDownloading] = useState(false);
  /** Questions added to the Word document. Kept on this page only: it says nothing about the answers. */
  const [chosenKeys, setChosenKeys] = useState([]);
  const form = useAnswers({ projectId: project.id, userId: access.user.id, answers });

  const canAnswer = canUploadDocument(access, project, requirement);
  const canEditDetails = canAnswer && canEditProject(access, project);
  const canEditTaxYear = canAnswer && hasPermission(access, PERMISSION.FISCAL_YEAR_MANAGE) && canViewClient(access, { id: project.clientId });
  const canEdit = (key) => (isTaxYearDate(key) ? canEditTaxYear : isProjectDetail(key) ? canEditDetails : canAnswer);
  const canDownload = canDownloadDocument(access, project, requirement);
  const section = QUESTIONNAIRE.find((item) => String(item.number) === filters.section) ?? QUESTIONNAIRE[0];
  const index = QUESTIONNAIRE.indexOf(section);
  const previous = QUESTIONNAIRE[index - 1];
  const next = QUESTIONNAIRE[index + 1];
  const counts = QUESTIONNAIRE.map((item) => countSaved(item, form.saved));
  const wordKeys = documentSections(chosenKeys).flatMap(({ questions }) => questions.map(({ key }) => key));
  const needed = counts.filter((count) => !count.isOptional);
  const done = needed.reduce((sum, count) => sum + count.done, 0);
  const total = needed.reduce((sum, count) => sum + count.total, 0);

  // The list of sections scrolls by itself, so the open one is always in view. Only a change of section moves the page.
  const nav = useRef(null);
  const shownSection = useRef(section.number);
  useEffect(() => {
    const current = nav.current.querySelector('[aria-current]');
    nav.current.scrollTo({ left: current.offsetLeft - 16, top: current.offsetTop - nav.current.clientHeight / 3 });
    if (shownSection.current === section.number) return;
    shownSection.current = section.number;
    heading.current.focus({ preventScroll: true });
    heading.current.scrollIntoView({ block: 'start' });
  }, [section.number]);

  /** Going on needs every required answer before that section to keep to its word limit. Going back never does. */
  const open = (number) => {
    form.save();
    const tooLong = number > section.number && QUESTIONNAIRE.filter((item) => item.number < number)
      .flatMap((item) => item.questions.map((question, position) => ({ ...question, section: item.number, number: position + 1 })))
      .find(({ key, isOptional }) => !isOptional && isOverWordLimit(key, form.values[key]));
    if (tooLong) {
      toast.error(`Question ${tooLong.number} is over its limit of ${tooLong.maxWords.toLocaleString('en-CA')} words. Shorten it to continue.`);
      if (tooLong.section === section.number) document.getElementsByName(tooLong.key)[0]?.focus();
      else setFilter('section', tooLong.section === 1 ? '' : String(tooLong.section));
      return;
    }
    setFilter('section', number === 1 ? '' : String(number));
  };
  const includeInWord = (key, isIncluded) => setChosenKeys((keys) => (isIncluded ? [...keys, key] : keys.filter((item) => item !== key)));
  /** Nothing to choose in a section that is always in the document as a whole. */
  const inWord = (question) => (!canDownload || section.questions.every(isAlwaysInDocument) ? undefined : isAlwaysInDocument(question) ? 'always' : chosenKeys.includes(question.key));
  /** The document is made from the database, so everything typed that belongs in it has to be there first. */
  const downloadWord = async () => {
    setIsDownloading(true);
    if (canAnswer) await form.save();
    const isComplete = !form.unsavedKeys().some((key) => wordKeys.includes(key));
    if (isComplete) await download(downloadService.getQuestionnaireDocument(project.id, chosenKeys));
    else toast.error('Some answers are not saved yet, so the document would miss them. Fix them first, then download again.');
    setIsDownloading(false);
  };
  const saveDraft = async () => { if (await form.save()) toast.success('Draft saved.'); };

  return (
    <>
      <PageHeader title="SR&ED questionnaire" description={`${project.name} · ${project.client.name} · ${project.fiscalYear.label}`}
        aside={<span className="page-code">{project.code}</span>}
        back={{ to: `/projects/${project.id}?stage=${requirement.stageKey}`, label: 'Project documentation' }}
        actions={canDownload && <Button icon={Download} isLoading={isDownloading} onClick={downloadWord}>Download Word ({plural(wordKeys.length, 'question')})</Button>} />
      <div className="checklist">
        <nav ref={nav} className="stage-nav is-long" aria-label="Questionnaire sections">
          {QUESTIONNAIRE.map((item, position) => {
            const { done: answered, total: asked, isOptional } = counts[position];
            return (
              <button key={item.number} type="button" aria-current={item === section ? 'step' : undefined} onClick={() => open(item.number)}>
                <span className={`stage-number ${answered === asked ? 'is-done' : ''}`}>{answered === asked ? <Check size={14} aria-label={`${item.number}, complete`} /> : item.number}</span>
                <strong>{item.title}</strong>
                <small>{answered} of {asked} answered{isOptional && ', optional'}</small>
              </button>
            );
          })}
        </nav>

        <div>
          <section className="panel questionnaire-section" key={section.number} aria-labelledby="questionnaire-heading">
            <header>
              <h2 id="questionnaire-heading" ref={heading} tabIndex={-1}>{section.number}. {section.title}</h2>
              {canAnswer && <p>{section.number === 1 && canEditDetails ? `These are the project’s own details. Changing them here changes them everywhere. ${canEditTaxYear ? 'The tax year dates are shared by every project in that fiscal year.' : 'Only people who manage fiscal years can change the tax year.'}`
                : section.number === 1 ? 'These are the project’s own details. Only people who can edit the project can change them.'
                  : counts[index].isOptional ? 'These questions are optional. The Word document has only the ones you include.' : 'If a question does not apply, write “Not applicable”.'}</p>}
            </header>
            <div className="question-list">
              {section.questions.map((question, position) => (
                <QuestionField key={question.key} number={position + 1} question={question} value={form.values[question.key]} error={form.problemOf(question.key)}
                  conflict={form.conflicts[question.key]} readOnly={!canEdit(question.key)}
                  inWord={inWord(question)} onIncludeInWord={(isIncluded) => includeInWord(question.key, isIncluded)}
                  onChange={(text) => form.setAnswer(question.key, text)} onResolve={(keepMine) => form.resolveConflict(question.key, keepMine)} />
              ))}
            </div>
          </section>

          <div className="section-steps">
            {previous && <Button icon={ArrowLeft} onClick={() => open(previous.number)}>Previous section</Button>}
            {next && <Button variant="primary" icon={ArrowRight} onClick={() => open(next.number)}>Next section</Button>}
          </div>

          {!next && (
            <section className="panel word-download">
              <div>
                <h2>Word document</h2>
                <p>{done === total ? 'All required questions are answered.' : `${plural(total - done, 'required question')} not answered yet. You can download a draft at any time.`}
                  {!canDownload && ' You do not have permission to download it.'}</p>
                {canDownload && (
                  <>
                    <p>It will have these questions. Use the checkboxes under the other questions to add them.</p>
                    <ul>
                      {QUESTIONNAIRE.map((item) => {
                        const numbers = item.questions.flatMap(({ key }, position) => (wordKeys.includes(key) ? [position + 1] : []));
                        return <li key={item.number}><strong>{item.title}:</strong> {numbers.length === item.questions.length ? `all ${numbers.length}` : numbers.join(', ') || 'none'}</li>;
                      })}
                    </ul>
                  </>
                )}
              </div>
              {canDownload && <Button variant="primary" icon={Download} isLoading={isDownloading} onClick={downloadWord}>{isDownloading ? 'Preparing…' : 'Download Word Document (.docx)'}</Button>}
            </section>
          )}

          <div className="answer-status">
            <SaveStatus form={form} canAnswer={canAnswer} summary={`${done} of ${total} required questions answered`} />
            {canAnswer && <Button size="small" isLoading={form.isSaving} disabled={!form.isDirty} onClick={saveDraft}>Save draft</Button>}
          </div>
        </div>
      </div>
    </>
  );
}

function SaveStatus({ form: { isSaving, isDirty, error, heldBack, savedAt }, canAnswer, summary }) {
  const show = (tone, Icon, text) => <p className={tone} role="status"><Icon size={16} aria-hidden /><span>{text}</span></p>;
  if (!canAnswer) return show('', Eye, `View only · ${summary}`);
  if (isSaving) return show('', LoaderCircle, 'Saving…');
  if (isDirty && error) return show('is-error', TriangleAlert, `Not saved. ${error.message} Your text is still here.`);
  if (heldBack) return show('is-error', TriangleAlert, `${plural(heldBack, 'answer')} not saved. Look for the message under the question.`);
  if (isDirty) return show('', CircleDashed, 'Unsaved changes');
  const time = savedAt?.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  return show('is-saved', CircleCheck, `${time ? `Saved at ${time}` : 'All changes saved'} · ${summary}`);
}
