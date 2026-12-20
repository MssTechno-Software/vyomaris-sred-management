import { CLIENT_STATUS, DOCUMENT_STATUS, IDEA_STATUS, PERMISSION, ROLE, USER_STATUS, isClientInformation, isWordQuestionnaire } from '@/config';
import { PROJECT_TABLES, readAction } from '@/data/source';
import { canEditClientInformation, canReviewDocument, canUploadDocument, canViewClient, canViewIdea, hasPermission } from '@/domain/permissions';
import { isActiveProject, isDueSoon, isOverdue, needsAttention, needsUpload } from '@/domain/workflow';

/** Open items per employee. Without access to the employee list, only people on the caller's projects appear. */
function workloadOf({ access, db, views }, projects) {
  return db.list('users', (user) => user.roleId === ROLE.EMPLOYEE && user.status === USER_STATUS.ACTIVE).map((user) => {
    const own = projects.filter((project) => project.team.some((member) => member.userId === user.id));
    return { user: views.userRef(user.id), projectCount: own.length, openItems: own.reduce((sum, { progress }) => sum + progress.pending + progress.revisionRequired, 0) };
  }).filter((entry) => entry.projectCount || hasPermission(access, PERMISSION.EMPLOYEE_VIEW)).sort((a, b) => b.openItems - a.openItems);
}

export const dashboardService = {
  /** Figures and work lists for all three dashboards, already limited to what the caller may see. */
  getDashboard: readAction([...PROJECT_TABLES, 'projectIdeas', 'users'], (context) => {
    const { access, db, views } = context;
    const { entityScope, ideaView, projectView, stagesWithRequirements, visibleProjects } = views;
    const projects = visibleProjects(access).filter(isActiveProject).map((project) => projectView(access, project))
      .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
    const ids = new Set(projects.map((project) => project.id));
    const clients = db.list('clients', (client) => canViewClient(access, client));
    const pendingReviews = db.list('documents', (doc) => doc.entityType === 'requirement' && ids.has(doc.projectId) && doc.status === DOCUMENT_STATUS.UPLOADED)
      .filter((doc) => {
        const { project, requirement } = entityScope('requirement', doc.entityId);
        return !requirement.isNotApplicable && canReviewDocument(access, project, requirement);
      }).length;

    const tasks = projects.flatMap((project) => stagesWithRequirements(access, project).flatMap((stage) => stage.requirements
      .filter((entry) => needsUpload(entry) && (isClientInformation(entry)
        ? canEditClientInformation(access, project) : canUploadDocument(access, project, entry)))
      .map((entry) => ({
        id: entry.id, title: entry.title, itemNumber: entry.itemNumber, status: entry.status, isRequired: entry.isRequired, isQuestionnaireForm: isWordQuestionnaire(entry),
        reviewComment: entry.documents.find((doc) => doc.reviewComment)?.reviewComment ?? '',
        project: { id: project.id, code: project.code, name: project.name }, stageKey: stage.key, isCurrentStage: stage.key === project.stage,
      }))));

    return {
      counts: {
        clients: clients.length,
        activeClients: clients.filter((client) => client.status === CLIENT_STATUS.ACTIVE).length,
        activeProjects: projects.length,
        pendingReviews,
        revisions: projects.reduce((sum, project) => sum + project.progress.revisionRequired, 0),
        overdue: projects.filter(isOverdue).length,
        dueSoon: projects.filter(isDueSoon).length,
        attention: projects.filter(needsAttention).length,
      },
      projects,
      tasks,
      workload: workloadOf(context, projects),
      openIdeas: db.list('projectIdeas', (idea) => idea.status === IDEA_STATUS.POTENTIAL && canViewIdea(access, idea)).map(ideaView),
    };
  }),
};
