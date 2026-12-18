# VYOMARIS: SR&ED documentation management

A React frontend for collecting, reviewing and handing over SR&ED documentation.
Each project belongs to a client and a fiscal year, and has a checklist split into five stages.

**This is a frontend-only prototype.** It runs on mock data in the browser. There is no server, no real
authentication and no permanent file storage. The code is layered so that a backend can replace the mock data
without redesigning the screens.

## Run it

Needs Node.js 22.12 or newer.

```
npm install
npm run dev       # development server
npm test          # service, permission and workflow tests
npm run build     # production build in dist/
```

## Demo sign-in

The sign-in page has a button for each role, or you can type:

| Role | Email | Password | What they see |
| --- | --- | --- | --- |
| Admin | `admin@dastra.demo` | `Admin@123` | Everything, including clients, ideas, employees and permissions |
| Manager | `manager@dastra.demo` | `Manager@123` | Projects they manage, the review queue and activity |
| Employee | `employee@dastra.demo` | `Employee@123` | Assigned projects, limited to the stages they were given |

Managers and employees see a client's company name, but not its profile, agreements or financial records.
Everyone else, including employees you add, signs in with `Welcome@123`.
To start over, open the account menu at the bottom of the sidebar and choose **Reset demo data**.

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

**Waiting for a source file:** `SRED_Final_Checklist.pdf` was not available. The questionnaire questions and any extra
supporting records it lists are therefore missing, not guessed. Add them in `src/config/documentation.js`
(`QUESTIONNAIRE` and the checklist items).

## Permissions

`src/domain/permissions.js` is the only place that decides access. Two layers apply:

1. The role permission is the most a role can do. Edit it on the **Permissions** page.
2. On a project, people who cannot view every project also need a grant on their assignment: view, upload, edit, download,
   delete and review for each stage, plus the project actions in `src/config/access.js`. A project's manager has all of
   these grants. Confidential records always need a separate permission.

## Structure

```
src/
  config/       Configuration: environment, roles, permissions, access grants, statuses, stages and checklist
  models/       Entity types (JSDoc)
  domain/       Business logic: permission rules, workflow rules, validation. No React, no data access
  services/     The only way screens read or change data
  data/mock/    Mock database, seed data, demo session and in-memory files
  data/http/    HTTP client for the future backend. Nothing calls it yet
  hooks/        useServiceQuery, useServiceAction, useFilters
  context/      Signed-in person, toast messages
  components/   Reusable UI, grouped by feature
  pages/        One file per route
  lib/          Dates, formatting, response envelope, query client
  styles/       Design tokens first, then base, components, layout and pages
tests/          Vitest tests that run against the services
```

Rules that keep the layers replaceable:

- Pages and components import from `@/services`, never from `@/data`.
- Permission decisions come from `domain/permissions.js`. Components do not compare role names to decide access.
- Server-like data lives in TanStack Query. Open dialogs and drafts are component state. Filters and tabs are in the URL.

## Services

| Module | Responsibility |
| --- | --- |
| `authService` | Sign in and out, current user with permissions, session refresh, demo reset |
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
Project *─* User            through EmployeeAssignment (stagePermissions, projectPermissions, canViewConfidential)
Role *─* Permission         through RolePermission
Document     belongs to a requirement, client, idea, note or project (entityType + entityId)
Note         belongs to a client, project, idea or requirement (entityType + entityId)
ActivityLog  records who did what, with clientId and projectId for filtering
```

A requirement's status is not stored, except for Not Applicable. `domain/workflow.js` derives it from its documents, so
the two can never disagree. A document with `sourceDocumentId` points to a client document instead of copying it.

## Mock data and localStorage

`data/mock/seed.js` creates fictional data with dates relative to today. `data/mock/database.js` keeps it in memory and
saves it after every change.

| localStorage key | Contents |
| --- | --- |
| `vyomaris.sred.database.v1` | All mock tables, including document metadata |
| `vyomaris.sred.session.v1` | The id of the signed-in demo user |

Change the `v1` suffix if you change the shape of the tables, so old saved data is ignored.

**Files are never written to localStorage.** Uploads are kept in memory by `fileVault.js` and are gone after a reload or
sign-out, while their metadata stays. Object URLs exist only while a preview or download is running. Sample documents have no
real file, so they open a placeholder that says so. Upload progress is simulated.

## Environment variables

Copy `.env.example` to `.env.local`. Only `src/config/env.js` reads these values.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Base URL of the future backend. Leave it empty for now |
| `VITE_APP_ENV` | `development`, `staging` or `production` |
| `VITE_DEMO_MODE` | `false` hides demo sign-in buttons and the reset option. It does not connect a backend |
| `VITE_MOCK_LATENCY_MS` | Delay added to mock calls so loading states are visible |

Everything prefixed with `VITE_` is visible in the browser. Never put secrets there.

## Connecting a backend

Replace the inside of service functions and keep their names, arguments and returned data. The paths below are only examples;
no endpoints exist yet.

```js
// Before: services/clientService.js
getClientById: mockAction((access, id) => { /* reads the mock database */ }),

// After
getClientById: (id) => httpClient.get(`/clients/${id}`),
createClient: (data) => httpClient.post('/clients', data),
```

`mockAction` supplies `access` as the first argument. Screens never pass it, and an API works it out from the token.
`httpClient` returns the same envelope, so hooks and components stay as they are.

Suggested order:

1. **Sign-in.** In `authService`, post the credentials, pass the access token to `setAccessToken()`, and return
   `{ user, permissions, assignments }`. Keep the refresh token in an httpOnly cookie. Retrying a request after a token
   refresh belongs in `httpClient` and is not written yet.
2. **Reads**, one service at a time. Return the joined fields that screens use, as shown in `data/mock/views.js`.
3. **Writes.** Return field errors with status 400 or 422 as `{ message, fields }`.
4. **Files.** In `documentService`, send `FormData`, which `httpClient` already passes through as multipart. Store files in
   private object storage and return short-lived signed URLs from `downloadService`. `fetch` does not report upload
   progress, so use `XMLHttpRequest` or direct-to-storage uploads to drive the existing `onProgress` callback.
5. **Delete `src/data/mock`** once nothing imports it, and set `VITE_DEMO_MODE=false`.

`tests/services.test.js` describes the behaviour the API needs to match.

### What the backend must do itself

The permission checks here only decide what the interface offers. Anyone can change code and data in their own browser, so
they are **not** security. The backend must independently check every permission and project assignment, validate every
input, check uploaded file types and sizes, scan files, and write the activity log.

## Changing names and stages

- Product name: `appName` in `src/config/env.js`, and the title in `index.html`. The logo is in `public/brand/` and needs a light background.
- Stages, board columns and the standard checklist: `src/config/documentation.js`.
- Statuses: `src/config/statuses.js`.
- Sidebar entries: `src/components/layout/navigation.js`.
- Colours and type: `src/styles/tokens.css`. The sign-in page has its own theme in `src/styles/login.css`.

Use **Reset demo data** after changing stages, because saved projects keep the old ones.
