import { useState } from 'react';
import { ACCESS_PRESETS, ACCESS_PRESET_BY_ID, DOCUMENTATION_STAGES, PROJECT_ACTIONS, STAGE_ACTION, STAGE_ACTIONS } from '@/config';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useServiceAction } from '@/hooks/useService';
import { projectService } from '@/services';

const DEFAULT_PRESET = ACCESS_PRESETS[0];
const sameGrants = (a, b) => JSON.stringify(normal(a)) === JSON.stringify(normal(b));
const normal = ({ stagePermissions, projectPermissions }) => [
  DOCUMENTATION_STAGES.map(({ key }) => STAGE_ACTIONS.map(({ id }) => Boolean(stagePermissions[key]?.includes(id)))),
  PROJECT_ACTIONS.map(({ id }) => projectPermissions.includes(id)),
];

/**
 * Assign someone to a project, or change what they may do there. Give either a fixed `user` with
 * `projectOptions`, or a fixed `project` with `userOptions`. With `assignment`, both are fixed.
 */
export function AccessModal({ user, project, assignment, userOptions, projectOptions, onClose }) {
  const [userId, setUserId] = useState(user?.id ?? '');
  const [projectId, setProjectId] = useState(project?.id ?? '');
  const [grants, setGrants] = useState({
    stagePermissions: assignment?.stagePermissions ?? DEFAULT_PRESET.stagePermissions,
    projectPermissions: assignment?.projectPermissions ?? DEFAULT_PRESET.projectPermissions,
    canViewConfidential: assignment?.canViewConfidential ?? false,
  });
  const [error, setError] = useState(null);
  const { run, isPending } = useServiceAction(projectService.assignEmployee, { toastErrors: false });
  const presetId = ACCESS_PRESETS.find((preset) => sameGrants(preset, grants))?.id ?? '';

  /** Every other action needs View, so they switch on and off together. */
  const toggleStage = (key, action) => setGrants((current) => {
    const allowed = current.stagePermissions[key] ?? [];
    const isOn = allowed.includes(action);
    const next = isOn ? (action === STAGE_ACTION.VIEW ? [] : allowed.filter((id) => id !== action)) : [...new Set([STAGE_ACTION.VIEW, ...allowed, action])];
    return { ...current, stagePermissions: { ...current.stagePermissions, [key]: next } };
  });
  const toggleProject = (id) => setGrants((current) => ({
    ...current, projectPermissions: current.projectPermissions.includes(id) ? current.projectPermissions.filter((item) => item !== id) : [...current.projectPermissions, id],
  }));
  const submit = async (event) => {
    event.preventDefault();
    const result = await run(projectId, { userId, ...grants });
    if (result.ok) onClose(); else setError(result.error);
  };

  return (
    <Modal size="large" title={assignment ? `Access for ${user.name}` : 'Assign to project'} onClose={onClose}
      description={[user?.name, project && `${project.code} ${project.name}`].filter(Boolean).slice(assignment ? 1 : 0).join(', ')}>
      <form onSubmit={submit} noValidate>
        <div className="modal-body stack">
          {error && !error.fields && <p className="form-error" role="alert">{error.message}</p>}
          {!user && <Field label="Employee" type="select" placeholder="Choose a person" options={userOptions} value={userId} onChange={setUserId} error={error?.fields?.userId} />}
          {!project && <Field label="Project" type="select" placeholder="Choose a project" options={projectOptions} value={projectId} onChange={setProjectId} error={error?.fields?.projectId} />}
          <Field label="Start from" type="select" placeholder={presetId ? undefined : 'Custom access'} options={ACCESS_PRESETS.map(({ id, label }) => ({ value: id, label }))} value={presetId}
            onChange={(id) => id && setGrants((current) => ({ ...current, stagePermissions: ACCESS_PRESET_BY_ID[id].stagePermissions, projectPermissions: ACCESS_PRESET_BY_ID[id].projectPermissions }))} />
          <div className="field">
            <h3>Documents by stage</h3>
            <div className="access-stages">
              {DOCUMENTATION_STAGES.map(({ key, label }) => (
                <fieldset key={key}>
                  <legend>{label}</legend>
                  <div className="access-options">
                    {STAGE_ACTIONS.map((action) => (
                      <Field key={action.id} type="checkbox" label={action.label} aria-label={`${label}: ${action.label}`} value={grants.stagePermissions[key]?.includes(action.id)} onChange={() => toggleStage(key, action.id)} />
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </div>
          <div className="field">
            <h3>Project</h3>
            <div className="access-project">
              {PROJECT_ACTIONS.map((action) => <Field key={action.id} type="checkbox" label={action.label} value={grants.projectPermissions.includes(action.id)} onChange={() => toggleProject(action.id)} />)}
            </div>
          </div>
          <Field type="checkbox" label="Allow confidential records" hint="Client information, agreements and financial records. The person also needs View on Client Onboarding."
            value={grants.canViewConfidential} onChange={(value) => setGrants({ ...grants, canViewConfidential: value })} />
        </div>
        <footer className="modal-footer">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" isLoading={isPending}>{assignment ? 'Save access' : 'Assign'}</Button>
        </footer>
      </form>
    </Modal>
  );
}

/** "View and work in 3 stages": a short summary of one assignment. */
export function describeAccess({ stagePermissions, canViewConfidential }) {
  const stages = Object.values(stagePermissions).filter((actions) => actions.length);
  if (!stages.length) return 'No document access';
  const isViewOnly = stages.every((actions) => actions.length === 1);
  const count = `${stages.length} ${stages.length === 1 ? 'stage' : 'stages'}`;
  return `${isViewOnly ? 'Can view' : 'Works in'} ${count}${canViewConfidential ? ', confidential records allowed' : ''}`;
}
