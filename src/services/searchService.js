import { PERMISSION } from '@/config';
import { PROJECT_TABLES, readAction } from '@/data/source';
import { canViewClient, canViewIdea, canViewNote, documentAbilities, hasPermission } from '@/domain/permissions';

const LIMIT = 5;
const NOTE_PATH = {
  client: ({ client }) => `/clients/${client.id}?tab=notes`,
  project: ({ project }) => `/projects/${project.id}?tab=notes`,
  idea: ({ idea }) => `/clients/${idea.clientId}?tab=ideas`,
  requirement: ({ project, requirement }) => `/projects/${project.id}?stage=${requirement.stageKey}`,
};
const excerpt = (body) => { const text = body.replace(/\*\*|^- /gm, '').replace(/\s+/g, ' '); return text.length > 70 ? `${text.slice(0, 70)}…` : text; };

export const searchService = {
  /** @returns {{type:string, label:string, items:{id:string,title:string,subtitle:string,path:string}[]}[]} */
  search: readAction([...PROJECT_TABLES, 'clients', 'fiscalYears', 'projectIdeas', 'users'], ({ access, db, views }, query) => {
    const { clientRef, entityScope, visibleProjects } = views;
    const text = query.trim().toLowerCase();
    if (text.length < 2) return [];
    const hit = (...values) => values.join(' ').toLowerCase().includes(text);
    const yearLabel = (id) => db.get('fiscalYears', id)?.label ?? '';

    const projects = visibleProjects(access).filter((p) => hit(p.name, p.code, clientRef(p.clientId).name, yearLabel(p.fiscalYearId)))
      .map((p) => ({ id: p.id, title: p.name, subtitle: `${p.code}, ${clientRef(p.clientId).name}, ${yearLabel(p.fiscalYearId)}`, path: `/projects/${p.id}` }));
    const documents = db.list('documents', (doc) => hit(doc.name, db.get('documentVersions', doc.currentVersionId)?.fileName)).flatMap((doc) => {
      const scope = entityScope(doc.entityType, doc.entityId);
      if (!documentAbilities(access, scope).view || doc.entityType === 'note') return [];
      const { project, requirement, client, idea } = scope;
      const place = requirement ? [`${project.code}, ${project.name}`, `/projects/${project.id}?stage=${requirement.stageKey}`]
        : project ? [`${project.code}, ${project.name}`, `/projects/${project.id}?tab=overview`]
          : client ? [client.name, `/clients/${client.id}?tab=documents`] : [idea.title, `/clients/${idea.clientId}?tab=ideas`];
      return [{ id: doc.id, title: doc.name, subtitle: place[0], path: place[1] }];
    });
    const notes = db.list('notes', (note) => hit(note.body)).flatMap((note) => {
      const scope = entityScope(note.entityType, note.entityId);
      const name = scope.requirement?.title ?? scope.project?.name ?? scope.idea?.title ?? scope.client?.name;
      return canViewNote(access, note, scope) ? [{ id: note.id, title: excerpt(note.body), subtitle: name, path: NOTE_PATH[note.entityType](scope) }] : [];
    });

    const groups = [
      { type: 'project', label: 'Projects', items: projects },
      { type: 'client', label: 'Clients', items: db.list('clients', (c) => canViewClient(access, c) && hit(c.name, c.industry, c.contactName))
        .map((c) => ({ id: c.id, title: c.name, subtitle: c.industry, path: `/clients/${c.id}` })) },
      { type: 'document', label: 'Documents', items: documents },
      { type: 'idea', label: 'Project ideas', items: db.list('projectIdeas', (i) => canViewIdea(access, i) && hit(i.title, i.description))
        .map((i) => ({ id: i.id, title: i.title, subtitle: clientRef(i.clientId).name, path: `/clients/${i.clientId}?tab=ideas` })) },
      { type: 'note', label: 'Notes', items: notes },
      { type: 'employee', label: 'Employees', items: hasPermission(access, PERMISSION.EMPLOYEE_VIEW)
        ? db.list('users', (u) => hit(u.name, u.email, u.jobTitle)).map((u) => ({ id: u.id, title: u.name, subtitle: u.jobTitle, path: `/employees?query=${encodeURIComponent(u.name)}` }))
        : [] },
    ];
    return groups.filter((group) => group.items.length).map((group) => ({ ...group, items: group.items.slice(0, LIMIT) }));
  }),
};
