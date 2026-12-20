import { useId, useState } from 'react';
import { Check, ChevronDown, Download, Info, ListPlus, Lock } from 'lucide-react';
import { QUESTIONNAIRE, QUESTIONNAIRE_SOURCE, REQUIREMENT_STATUS, isClientInformation } from '@/config';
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
          <div className="stack" key={active.key}>
            {active.items.map((item) => (
              <ChecklistGroup key={item.number} number={item.number} title={item.title}
                requirements={item.requirements.filter((entry) => !entry.isQuestionnaire)}
                project={project} onEdit={setEditing} canAdd={canEditProject(access, project)} />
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

function ChecklistGroup({ number, title, requirements, project, onEdit, canAdd, children }) {
  const [expanded, setExpanded] = useState(true);
  const panelId = useId();
  const applicable = requirements.filter((entry) => !entry.isNotApplicable);
  const supplied = applicable.filter((entry) => entry.documents.length > 0 || entry.status === REQUIREMENT_STATUS.REVIEWED).length;
  const measure = requirements.some(isClientInformation) ? 'complete' : 'with documents';

  return (
    <section className="panel checklist-group">
      <header className="panel-header is-nowrap">
        <h3 className="grow">
          <button type="button" className="group-toggle" aria-expanded={expanded} aria-controls={panelId}
            onClick={() => setExpanded(!expanded)}>
            <ChevronDown size={16} aria-hidden />
            <span><span className="item-number">Item {number}</span>{title}</span>
            <span className="group-count">
              {applicable.length ? `${supplied} of ${applicable.length} ${measure}` : requirements.length ? 'None applicable' : 'No entries'}
            </span>
          </button>
        </h3>
        {canAdd && (
          <IconButton icon={ListPlus} label={`Add an entry to item ${number}`}
            onClick={() => { setExpanded(true); onEdit({ itemNumber: number, isRequired: false }); }} />
        )}
      </header>
      <div id={panelId} hidden={!expanded}>
        {children}
        <ul>{requirements.map((entry) => <RequirementItem key={entry.id} requirement={entry} project={project} onEdit={onEdit} />)}</ul>
      </div>
    </section>
  );
}

/** The SR&ED questionnaire of Item 4: its questions, then the Word and Excel files that answer it. */
function Questionnaire({ requirements, project, onEdit }) {
  if (!requirements.length) return null;
  return (
    <ChecklistGroup number={4} title="SR&ED questionnaire" requirements={requirements} project={project} onEdit={onEdit}>
      <details className="panel-body">
        <summary>Questionnaire instructions and questions</summary>
        <p>Answered in the Word and Excel files. Nothing is filled in automatically.</p>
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
      </details>
    </ChecklistGroup>
  );
}
