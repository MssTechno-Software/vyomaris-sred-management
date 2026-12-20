/**
 * Rows plus the related names and counts screens need. Works over any source with `list` and `get`:
 * the demo database, or the rows Supabase returned for the signed-in person.
 */
import { ITEM_BY_NUMBER, STAGE_BY_KEY, isClientInformation } from '@/config';
import { canViewProject, canViewRequirement } from '@/domain/permissions';
import { countRequirements, missingClientInformation, requirementStatus } from '@/domain/workflow';

export function createViews(db) {
  const userRef = (id) => {
    const user = id && db.get('users', id);
    return user ? { id: user.id, name: user.name, jobTitle: user.jobTitle, roleId: user.roleId } : null;
  };
  /** The only client facts every project member sees. */
  const clientRef = (id) => ({ id, name: db.get('clients', id)?.name ?? 'Removed client' });
  const projectRef = (id) => {
    const project = id && db.get('projects', id);
    return project ? { id: project.id, code: project.code, name: project.name, fiscalYear: db.get('fiscalYears', project.fiscalYearId)?.label } : null;
  };

  /* Scopes: what a document or note hangs off, in the shape domain/permissions expects. */
  const requirementWithStage = (requirement) => ({
    ...requirement, stageKey: db.get('documentationStages', requirement.documentationStageId).key,
  });
  function entityScope(entityType, entityId) {
    if (entityType === 'client') return { client: db.get('clients', entityId) };
    if (entityType === 'idea') return { idea: db.get('projectIdeas', entityId) };
    if (entityType === 'project') return { project: db.get('projects', entityId) };
    if (entityType === 'requirement') {
      const requirement = db.get('checklistRequirements', entityId);
      return requirement ? { requirement: requirementWithStage(requirement), project: db.get('projects', requirement.projectId) } : {};
    }
    const note = db.get('notes', entityId);
    return note ? { note, ...entityScope(note.entityType, note.entityId) } : {};
  }

  const versionView = (version) => ({ ...version, uploadedBy: userRef(version.uploadedById) });

  /** A reference shows the current version of the client document it points to. */
  function documentView(document) {
    const source = document.sourceDocumentId ? db.get('documents', document.sourceDocumentId) : null;
    /** People may see a referenced file without seeing the client document itself. Its latest version is the current one. */
    const version = document.sourceDocumentId && !source
      ? db.list('documentVersions', (v) => v.documentId === document.sourceDocumentId).sort((a, b) => b.versionNumber - a.versionNumber)[0]
      : db.get('documentVersions', (source ?? document).currentVersionId);
    return {
      ...document,
      currentVersion: versionView(version),
      isReference: Boolean(document.sourceDocumentId),
      reviewedBy: userRef(document.reviewedById),
    };
  }
  const documentsOf = (entityType, entityId) =>
    db.list('documents', (doc) => doc.entityType === entityType && doc.entityId === entityId).map(documentView);

  function hasClientInformation(projectId) {
    const project = db.get('projects', projectId);
    return !missingClientInformation(db.get('clients', project.clientId), db.get('fiscalYears', project.fiscalYearId)).length;
  }
  function requirementView(requirement) {
    const documents = documentsOf('requirement', requirement.id);
    return {
      ...requirementWithStage(requirement), documents, status: requirementStatus(requirement, documents, isClientInformation(requirement) && hasClientInformation(requirement.projectId)),
      commentCount: db.list('notes', (note) => note.entityType === 'requirement' && note.entityId === requirement.id).length,
    };
  }
  const requirementViewById = (id) => requirementView(db.get('checklistRequirements', id));

  /** The five stages, holding only the requirements this person may see. */
  function stagesWithRequirements(access, project) {
    const all = db.list('checklistRequirements', (r) => r.projectId === project.id).map(requirementWithStage);
    const visible = all.filter((r) => canViewRequirement(access, project, r)).map(requirementView);
    return db.list('documentationStages', (stage) => stage.projectId === project.id)
      .sort((a, b) => a.position - b.position)
      .map((stage) => {
        const requirements = visible.filter((r) => r.stageKey === stage.key).sort((a, b) => a.position - b.position);
        const numbers = [...new Set(requirements.map((r) => r.itemNumber))].sort((a, b) => a - b);
        return {
          ...stage, label: STAGE_BY_KEY[stage.key].label, requirements, counts: countRequirements(requirements),
          items: numbers.map((number) => ({ number, title: ITEM_BY_NUMBER[number].title, requirements: requirements.filter((r) => r.itemNumber === number) })),
          restrictedCount: (db.get('stageTotals', stage.id)?.total ?? all.filter((r) => r.stageKey === stage.key).length) - requirements.length,
        };
      });
  }

  function projectView(access, project) {
    const stages = stagesWithRequirements(access, project);
    return {
      ...project,
      client: clientRef(project.clientId),
      fiscalYear: { id: project.fiscalYearId, label: db.get('fiscalYears', project.fiscalYearId)?.label ?? 'Removed' },
      manager: userRef(project.managerId),
      continues: projectRef(project.continuesProjectId),
      team: db.list('employeeAssignments', (a) => a.projectId === project.id).map((assignment) => ({ ...assignment, user: userRef(assignment.userId) })),
      stages: stages.map(({ requirements, items, ...stage }) => stage),
      progress: countRequirements(stages.flatMap((stage) => stage.requirements)),
    };
  }

  const visibleProjects = (access) => db.list('projects', (project) => canViewProject(access, project));

  const ideaView = (idea) => ({
    ...idea, client: clientRef(idea.clientId), submittedBy: userRef(idea.submittedById), decidedBy: userRef(idea.decidedById),
    project: projectRef(idea.projectId), documents: documentsOf('idea', idea.id),
    noteCount: db.list('notes', (note) => note.entityType === 'idea' && note.entityId === idea.id).length,
  });

  return {
    userRef, clientRef, requirementWithStage, entityScope, versionView, documentView, documentsOf,
    requirementViewById, stagesWithRequirements, projectView, visibleProjects, ideaView,
  };
}
