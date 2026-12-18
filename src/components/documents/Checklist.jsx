import { useState } from 'react';
import { Check, Download, Info, ListPlus, Lock } from 'lucide-react';
import { QUESTIONNAIRE, QUESTIONNAIRE_SOURCE } from '@/config';
import { Button, IconButton } from '@/components/ui/Button';
import { FormModal } from '@/components/ui/FormModal';
import { EmptyState } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { canDownloadDocument, canEditProject } from '@/domain/permissions';
import { plural } from '@/lib/format';
import { checklistService, downloadService } from '@/services';
import { RequirementItem } from './RequirementItem';
import { useDownload } from './useDownload';

const isDone = ({ counts }) => counts.total > 0 && counts.reviewed === counts.total;
const hasFiles = (requirements) => requirements.some((entry) => entry.documents.length > 0);

/** The five documentation stages of a project, and the checklist of whichever is open. */
export function Checklist({ stages, project, activeKey, onChange }) {
  const { access } = useAuth();
  const download = useDownload();
  const [editing, setEditing] = useState(null);
  const isReadable = (stage) => stage.requirements.length > 0;
  const active = stages.find((stage) => stage.key === activeKey)
    ?? stages.find((stage) => stage.key === project.stage && isReadable(stage)) ?? stages.find(isReadable) ?? stages[0];
  const canDownload = active.requirements.some((entry) => canDownloadDocument(access, project, entry));

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = stages.at((stages.indexOf(active) + step) % stages.length);
    onChange(next.key);
    document.getElementById(`stage-${next.key}`)?.focus();
  };

  return (
    <div className="checklist">
      <div className="stage-nav" role="tablist" aria-label="Documentation stages" aria-orientation="vertical" onKeyDown={onKeyDown}>
        {stages.map((stage) => (
          <button key={stage.key} id={`stage-${stage.key}`} type="button" role="tab" aria-selected={stage === active} aria-controls="stage-panel"
            tabIndex={stage === active ? 0 : -1} onClick={() => onChange(stage.key)}>
            <span className={`stage-number ${isDone(stage) ? 'is-done' : ''}`}>{isDone(stage) ? <Check size={14} aria-label="All reviewed" /> : stage.position}</span>
            <strong>{stage.label}</strong>
            <small>
              {isReadable(stage) ? `${stage.counts.reviewed} of ${stage.counts.total} reviewed` : 'Restricted'}
              {stage.key === project.stage && <span className="stage-current">Kanban stage</span>}
            </small>
          </button>
        ))}
      </div>

      <div id="stage-panel" role="tabpanel" aria-labelledby={`stage-${active.key}`}>
        <header className="stage-header">
          <div>
            <h2>{active.label}</h2>
            <p>{describeStage(active)}</p>
          </div>
          {canDownload && hasFiles(active.requirements) && (
            <Button size="small" icon={Download} onClick={() => download(downloadService.getBundle({ projectId: project.id, stageKey: active.key }))}>Download stage</Button>
          )}
        </header>
        {!isReadable(active) ? (
          <div className="panel"><EmptyState icon={Lock} title="You do not have access to this stage" message="Ask an administrator if you need to work on these documents." /></div>
        ) : (
          <div className="stack">
            {active.items.map((item) => (
              <section key={item.number} className="panel">
                <header className="panel-header is-nowrap">
                  <h3><span className="item-number">Item {item.number}</span>{item.title}</h3>
                  {canEditProject(access, project) && (
                    <IconButton icon={ListPlus} label={`Add an entry to item ${item.number}`} onClick={() => setEditing({ itemNumber: item.number, isRequired: false })} />
                  )}
                </header>
                <ul>
                  {item.requirements.filter((entry) => !entry.isQuestionnaire).map((entry) => <RequirementItem key={entry.id} requirement={entry} project={project} onEdit={setEditing} />)}
                </ul>
              </section>
            ))}
            <Questionnaire requirements={active.requirements.filter((entry) => entry.isQuestionnaire)} project={project} onEdit={setEditing} />
          </div>
        )}
      </div>

      {editing && (
        <FormModal title={editing.id ? 'Edit checklist entry' : `Add an entry to item ${editing.itemNumber}`} submitLabel={editing.id ? 'Save entry' : 'Add entry'}
          description={editing.id ? undefined : 'It is added to this project only. The standard checklist does not change.'}
          initialValues={editing} onClose={() => setEditing(null)}
          action={(values) => (editing.id ? checklistService.updateRequirement(editing.id, values) : checklistService.createRequirement(active.id, values))}
          fields={[
            { name: 'title', label: 'What needs to be collected?' },
            { name: 'description', label: 'Details', type: 'textarea', optional: true },
            { name: 'isRequired', label: 'Required', type: 'checkbox', hint: 'Leave this off if it only applies to some projects.' },
          ]} />
      )}
    </div>
  );
}

function describeStage({ counts, restrictedCount, requirements }) {
  if (!requirements.length) return plural(restrictedCount, 'restricted entry', 'restricted entries');
  const parts = [
    `${counts.reviewed} of ${counts.total} reviewed`, counts.uploaded && `${counts.uploaded} to review`,
    counts.revisionRequired && `${plural(counts.revisionRequired, 'revision')} required`, counts.pending && `${counts.pending} pending`,
    restrictedCount && `${restrictedCount} restricted`,
  ];
  return parts.filter(Boolean).join(', ');
}

/** The SR&ED questionnaire of Item 4: its questions, then the Word and Excel files that answer it. */
function Questionnaire({ requirements, project, onEdit }) {
  if (!requirements.length) return null;
  return (
    <section className="panel">
      <header className="panel-header"><div><h3><span className="item-number">Item 4</span>SR&amp;ED questionnaire</h3><p>Answered in the Word and Excel files. Nothing is filled in automatically.</p></div></header>
      <div className="panel-body">
        {QUESTIONNAIRE.length ? (
          <ol className="questions">
            {QUESTIONNAIRE.map(({ heading, questions }) => (
              <li key={heading}>
                <h4>{heading}</h4>
                <ul>{questions.map(({ text, subquestions = [] }) => <li key={text}>{text}{subquestions.length > 0 && <ul>{subquestions.map((sub) => <li key={sub}>{sub}</li>)}</ul>}</li>)}</ul>
              </li>
            ))}
          </ol>
        ) : <p className="notice"><Info size={16} aria-hidden /><span>The questions have not been added yet. They come from {QUESTIONNAIRE_SOURCE}, which was not supplied. You can already upload the completed files below.</span></p>}
      </div>
      <ul>{requirements.map((entry) => <RequirementItem key={entry.id} requirement={entry} project={project} onEdit={onEdit} />)}</ul>
    </section>
  );
}
