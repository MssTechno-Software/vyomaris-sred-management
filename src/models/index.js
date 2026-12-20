/**
 * Entity shapes shared by services and UI. Each typedef maps to one relational table:
 * ids are primary keys, `somethingId` fields are foreign keys, timestamps are ISO 8601 UTC
 * and calendar dates are `YYYY-MM-DD`. Every row also has createdAt and updatedAt.
 *
 * @typedef {{id:string, label:string, description:string}} Role
 * @typedef {{id:string, group:string, label:string}} Permission
 * @typedef {{id:string, roleId:string, permissionId:string}} RolePermission
 * @typedef {{id:string, name:string, email:string, phone:string, jobTitle:string, roleId:string,
 *   status:'active'|'inactive'}} User
 * @typedef {{id:string, name:string, businessNumber:string, industry:string, address:string, contactName:string,
 *   contactEmail:string, contactPhone:string, claimPreparer:string, claimPreparerBusinessNumber:string, billingArrangement:string, status:string}} Client
 * @typedef {{id:string, clientId:string, label:string, startDate:string, endDate:string}} FiscalYear
 *
 * `code` is the editable, unique PRJ-0001 style id people see. `id` is the key and never changes.
 * `stage` is the Kanban stage, one of config STAGE. Nothing changes it except an explicit move.
 * @typedef {{id:string, code:string, clientId:string, fiscalYearId:string, managerId:string, name:string,
 *   description:string, objectives:string, uncertainties:string, technologyStack:string, proposedSolution:string,
 *   identificationCode:string, scienceCode:string, stage:string, startDate:string, dueDate:string|null,
 *   completedDate:string|null, continuesProjectId:string|null, ideaId:string|null}} Project
 * @typedef {{id:string, clientId:string, submittedById:string, title:string, description:string,
 *   uncertainties:string, researchPossibilities:string, status:string, decidedById:string|null,
 *   decidedAt:string|null, projectId:string|null}} ProjectIdea
 * @typedef {{id:string, projectId:string, key:string, position:number}} DocumentationStage
 * @typedef {{id:string, projectId:string, documentationStageId:string, itemNumber:number, title:string,
 *   description:string, position:number, isRequired:boolean, isConfidential:boolean, isQuestionnaire:boolean,
 *   isLink:boolean, isNotApplicable:boolean}} ChecklistRequirement
 *
 * One answer of the Item 4 questionnaire. `questionKey` is a key of config QUESTIONNAIRE. Its fiscal year is the project's.
 * @typedef {{projectId:string, questionKey:string, answer:string, updatedById:string}} QuestionnaireAnswer
 *
 * A document belongs to a checklist requirement, client, idea, note or project (entityType + entityId).
 * `sourceDocumentId` makes it a reference to a client-level document instead of a second copy.
 * @typedef {{id:string, entityType:string, entityId:string, clientId:string|null, projectId:string|null,
 *   sourceDocumentId:string|null, kind:'file'|'link', category:string, name:string, description:string,
 *   status:string, currentVersionId:string|null, reviewComment:string, reviewedById:string|null,
 *   reviewedAt:string|null}} Document
 * @typedef {{id:string, documentId:string, versionNumber:number, fileName:string, mimeType:string, sizeBytes:number,
 *   storageKey:string|null, url:string|null, uploadedById:string}} DocumentVersion
 *
 * stagePermissions maps a stage key to its allowed actions, e.g. {baPlanning: ['view','upload']}.
 * @typedef {{id:string, projectId:string, userId:string, stagePermissions:Record<string,string[]>,
 *   projectPermissions:string[], canViewConfidential:boolean}} EmployeeAssignment
 * @typedef {{id:string, entityType:'client'|'project'|'idea'|'requirement', entityId:string, projectId:string|null,
 *   authorId:string, body:string, visibility:'team'|'private', isPinned:boolean, editedAt:string|null}} Note
 * @typedef {{id:string, actorId:string, action:string, entityType:string, entityId:string, clientId:string|null,
 *   projectId:string|null, requirementId:string|null, summary:string}} ActivityLog
 *
 * Who is asking, and what they may do. Returned by authService; consumed by domain/permissions.
 * @typedef {{user:User, permissions:string[], assignments:{projectId:string, clientId:string, isManager:boolean,
 *   stagePermissions:object, projectPermissions:string[], canViewConfidential:boolean}[]}} Access
 *
 * Every service function resolves to one of these and never rejects.
 * @typedef {{ok:true, data:any, message:string|null}} ServiceSuccess
 * @typedef {{ok:false, error:{code:string, message:string, fields?:Record<string,string>}}} ServiceFailure
 */
export {};
