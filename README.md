# VYOMARIS: SR&ED documentation management

A React frontend for collecting, reviewing and handing over SR&ED documentation.
Each project belongs to a client and a fiscal year, and has a checklist split into five stages.

Supabase is its only data source: real sign-in, a Postgres database whose own rules decide who sees what, and private file storage.
Missing or invalid settings show a configuration error, and a failed request shows an error. Nothing stands in for missing data.

## Run it

Needs Node.js 22.12 or newer.

```
npm install
npm run dev       # development server
npm test          # the services and the database rules, on a real Postgres
npm run build     # production build in dist/
```

## Set up Supabase

The app needs the migrations, the Edge Function and one administrator. Nothing here needs a GitHub connection.

1. **Settings.** Copy `.env.example` to `.env.local` and fill in the project URL and the *publishable* key.
2. **Database.** Review `supabase/migrations`, then apply the files in order:

   ```
   npx supabase login
   npx supabase link --project-ref <project ref>
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```

   They only create new objects. They are written for a project without tables of the same names, and stop if one exists.
3. **Sign-in settings**, in the dashboard under Authentication:
   - Turn off **Allow new users to sign up**. A stranger who signs up gets no access anyway, but there is no reason to allow it.
   - Set the **Site URL** to the app's address, and add `<address>/set-password` to the redirect URLs, also for `http://localhost:5173`.
   - Set the minimum password length to 12, which is what the app asks for.
   - Add your own **SMTP** server. The built-in one sends very few emails, and only to members of the Supabase organisation.
4. **Invitations.** Deploy the function that emails new people. `APP_URL` is where the app runs, with commas between several:

   ```
   npx supabase secrets set APP_URL=https://sred.example.com,http://localhost:5173
   npx supabase functions deploy invite-person
   ```

   Supabase gives the function its secret key. Do not copy that key anywhere.

### The first administrator

Nobody can make themselves an administrator through the app or its API, so the project owner does it once:

1. In the dashboard, open Authentication, Users, **Add user**. Enter the person's email and a strong password, and confirm the email.
2. In the SQL editor, run this with their details:

   ```sql
   select private.bootstrap_first_admin('person@example.com', 'Their Name', 'Managing Director');
   ```

It refuses to run again once an administrator exists. After that, administrators add everyone else, including other
administrators, on the **Employees** page, and assign people to projects there or on a project's **Team** panel.

## The five stages

| Stage | Checklist items |
| --- | --- |
| Client Onboarding | 1, 2, 3 |
| Business Analysis (BA) and Planning | 4, with the SR&ED questionnaire |
| Technical Architecture and Design | 6 |
| Application Development | 8, 9 |
| Deployment and Project Closure | 10 |

Items 5 and 7 were removed from the original checklist and the numbering is kept, so the gaps are intended.

The same five stages are the columns of the Kanban board. A project's column and the status of its documents are
independent: moving a card never changes a document, and reviewing documents never moves a card.
Document statuses are Pending, Uploaded, Reviewed, Revision Required and Not Applicable.

### The SR&ED Word questionnaire

Item 4's Word questionnaire is answered on its own page, `/projects/:projectId/questionnaire`, not uploaded. The Excel
workbook beside it is still a file. Its three sections of eight questions, with
their word limits, are in `src/config/questionnaire.js`.

- Section 1, and the overview in section 2, show the project's own details and save back to the project. The tax year dates are
  those of its fiscal year, and the completion date is the actual one if there is one, otherwise the expected one. Every other
  answer is a row in `questionnaire_answers`, one per project and question.
- Long answers have a word limit: 350, 700 and 350 for CRA lines 242, 244 and 246, and 1,000 for the others. The page counts while
  someone types, and neither it nor the database saves an answer over its limit. The limits are also in the migration
  `20261220000300_questionnaire_sections.sql`, so change both together.
- Answers save themselves shortly after typing stops, and with **Save draft**. An answer the database refuses shows why under its
  question and never holds back the others. If someone else changed the same answer in the
  meantime, neither text is lost: the page shows both and asks which to keep.
- Reading needs "View the SR&ED questionnaire" on the project, and answering needs "Answer the questionnaire and upload its
  documents". Project details also need "Edit project", and the tax year dates
  permission to manage fiscal years.
- The entry is complete once every question of sections 1 and 2 except the identification code has a saved answer. Section 3 is
  optional. "Not applicable" is an answer.
- **Download Word Document (.docx)** builds the document from the saved answers, in `src/lib/questionnaireDocument.js`. It always has eleven
  questions: all of section 1 under "Project Information", and those for CRA lines 242, 244 and 246 under "SR&ED Questionnaire",
  numbered from 1 and without the CRA lines and word limits.
  A checkbox under each of the other thirteen adds it to a download. The choice stays on the open page and is never saved.
  `documentSections` in `src/config/questionnaire.js` decides this.
- Answers to questions that are no longer asked stay in `questionnaire_answers`, but are not shown.
- Word files uploaded before this existed stay in the entry and can still be opened, but no longer decide its status.

## Permissions

**The database decides access**, in `supabase/migrations/20261218000200_access.sql`.
`src/domain/permissions.js` holds the same rules so that the interface offers only what will work. Change both together.
Two layers apply:

1. The role permission is the most a role can do. Edit it on the **Permissions** page.
2. On a project, people who cannot view every project also need a grant on their assignment: view, upload, edit, download,
   delete and review for each stage, plus the project actions in `src/config/access.js`. A project's manager has all of
   these grants. Confidential records always need a separate permission.

Some limits are fixed, and the permission matrix cannot change them:

- Employees never see a project they do not manage or are not assigned to.
- Only administrators can add or change administrators, or edit the permission matrix.
- One administrator always stays active.
- Nobody can allow confidential records on a project without having that access themselves.
- Leaving a project, or becoming inactive, ends access at once, including to one's own notes there.

### How the database enforces this

- Every table has row level security. Signed-in people get read access to the rows their policies allow, and nothing else.
- No table accepts a direct write. Each change goes through a function in `20261218000300_operations.sql`, which checks
  permission, validates, writes the activity log and does it all in one transaction.
- The client name, fiscal year label and colleagues' names that everyone on a project sees come from
  `private.reference_names()`. The full rows stay closed.
- Files are in a private bucket. Policies check each path, and an earlier version needs the history permission.
- A sign-in without an active profile can read nothing.

## Structure

```
src/
  config/       Configuration: environment, roles, permissions, access grants, statuses, stages and checklist
  models/       Entity types (JSDoc)
  domain/       Business logic: permission rules, workflow rules, validation. No React, no data access
  services/     The only way screens read or change data
  data/source.js   How every service reads from and writes to Supabase
  data/checks.js   Checks services run before a call
  data/views.js    Joins rows into what screens need
  data/supabase/   Database calls, sign-in and file storage
  data/http/       HTTP client for a separate API. Nothing calls it
  hooks/        useServiceQuery, useServiceAction, useFilters
  context/      Signed-in person, toast messages
  components/   Reusable UI, grouped by feature
  pages/        One file per route
  lib/          Dates, formatting, response envelope, query client
  styles/       Design tokens first, then base, components, layout and pages
tests/          Vitest tests
supabase/
  migrations/   Tables, read policies, operations and storage rules, in that order
  functions/    invite-person, the only code that uses a secret key
```

Rules that keep the layers replaceable:

- Pages and components import from `@/services`, never from `@/data`.
- Permission decisions come from `domain/permissions.js`. Components do not compare role names to decide access.
- Server-like data lives in TanStack Query. Open dialogs and drafts are component state. Filters and tabs are in the URL.

## Services

| Module | Responsibility |
| --- | --- |
| `authService` | Sign in and out, current user with permissions, password reset |
| `clientService` | Clients |
| `fiscalYearService` | Fiscal years of a client |
| `projectService` | Projects, project IDs, board stage, assignments and their access |
| `projectIdeaService` | Ideas, decisions, turning an idea into a project |
| `checklistService` | The five stages, their requirements and statuses |
| `documentService` | Upload, link, reuse a client document, replace, review, versions, delete |
| `downloadService` | Files for preview and download, ZIP bundles, checklist CSV |
| `employeeService` | People |
| `permissionService` | The role permission matrix |
| `notesService` | Notes on clients, projects and ideas, and comments on checklist entries |
| `activityService` | Activity history |
| `searchService` | Search across everything the person may see |
| `dashboardService` | Combined figures for the three dashboards |

Every asynchronous service function resolves to the same envelope and never rejects:

```js
{ ok: true, data, message }                       // message is shown as a toast when present
{ ok: false, error: { code, message, fields } }   // fields maps form field names to messages
```

Codes are in `lib/result.js`: `VALIDATION`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `NETWORK`,
`NOT_CONFIGURED`, `UNKNOWN`. `QueryBoundary` turns them into loading, empty and error screens, `FormModal` shows
field errors, and `UNAUTHENTICATED` returns the person to the sign-in page.

## Data models

All types are in `src/models/index.js`. Each one maps to a relational table: `id` is the primary key, `…Id` fields are
foreign keys, timestamps are ISO 8601 UTC, and calendar dates are `YYYY-MM-DD`.

```
Client 1─* FiscalYear 1─* Project 1─* DocumentationStage 1─* ChecklistRequirement
Client 1─* ProjectIdea 0..1─ Project
Document 1─* DocumentVersion
Project 1─* QuestionnaireAnswer (one per question)
Project *─* User            through EmployeeAssignment (stagePermissions, projectPermissions, canViewConfidential)
Role *─* Permission         through RolePermission
Document     belongs to a requirement, client, idea, note or project (entityType + entityId)
Note         belongs to a client, project, idea or requirement (entityType + entityId)
ActivityLog  records who did what, with clientId and projectId for filtering
```

A requirement's status is not stored, except for Not Applicable. `domain/workflow.js` derives it from its documents, so
the two can never disagree. Item 1's Client information is answered with boxes instead of files. They show and save the
client and the project's fiscal year, which the New client form also fills in. The entry is complete once every box except the
claim preparer's is saved, whatever files were added to it before. A document with `sourceDocumentId` points to a client document instead of copying it.

## Environment variables

Copy `.env.example` to `.env.local`. Only `src/config/env.js` reads these values.

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key. It is meant to be public. Never use a secret or `service_role` key |
| `VITE_API_BASE_URL` | Base URL of a separate API. Not used |
| `VITE_APP_ENV` | `development`, `staging` or `production` |

Everything prefixed with `VITE_` is visible in the browser. Never put secrets there.

## Adding a service function

`data/source.js` has two helpers. A read gets the rows the person may see:

```js
getClients: readAction(['clients', 'projects'], ({ access, db, views }, filters) => { /* db.list, db.get */ }),
```

A write calls a database function, which must check permission itself:

```js
updateClient: writeAction(async (id, data) => ok(await rpc('save_client', { p_id: id, p_data: data }), 'Client saved.')),
```

Put schema changes in a new migration file. Never edit one that has been applied.
`tests/supabase.test.js` runs all migrations on a real Postgres inside the test process, then checks what each role can reach.

### Known limits

- Uploaded files are not scanned for malware. File types are checked by name, and previews never run as web pages.
- Upload progress moves per file. Files over the project's storage limit are refused; that limit is 50 MB on the free plan.
- A sign-in email cannot be changed in the app.
- Each read loads every row the person may see in the tables it needs. That suits a firm with hundreds of projects. Activity is
  limited to the latest 5,000 entries.

## Changing names and stages

- Product name: `appName` in `src/config/env.js`, and the title in `index.html`. The logo is in `public/brand/` and needs a light background.
- Stages, board columns and the standard checklist: `src/config/documentation.js`, and a new migration for `checklist_template`.
- Statuses: `src/config/statuses.js`.
- Sidebar entries: `src/components/layout/navigation.js`.
- Colours and type: `src/styles/tokens.css`. The sign-in page has its own theme in `src/styles/login.css`.

Projects that already exist keep the stages and checklist they were created with.
