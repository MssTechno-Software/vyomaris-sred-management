-- Item 4, SR&ED Word questionnaire: its answers are typed in the app and kept here, one row per project and question.
-- Adds one table, its read policy, public.save_questionnaire_answers and a guard against losing answers, and replaces
-- public.read_data so it can return the new table. No existing row, table, policy or permission is changed.
-- A project belongs to exactly one fiscal year (projects.fiscal_year_id), so its answers do too.

-- Section 1 is not here: the project's name, codes and overview stay in public.projects.
-- The question keys mirror src/config/questionnaire.js; a test fails if they drift apart.
create table public.questionnaire_answers (
  project_id uuid not null references public.projects (id),
  question_key text not null check (question_key in (
    'goal.objectives', 'goal.capabilities',
    'challenges.limitations', 'challenges.knowledgeGaps',
    'standardMethods.evaluated', 'standardMethods.limitations',
    'approaches.considered', 'approaches.hypotheses', 'approaches.reasoning',
    'shortcomings.unsuccessful', 'shortcomings.observed', 'shortcomings.changes',
    'uncertainties.attempted', 'uncertainties.unknown', 'uncertainties.notResolvable',
    'finalApproach.selected', 'finalApproach.reason', 'finalApproach.results',
    'future.satisfaction', 'future.plan',
    'experiments.performed', 'experiments.design', 'experiments.baseline', 'experiments.criteria',
    'experiments.variables', 'experiments.results', 'experiments.analysis', 'experiments.influence',
    'conclusions.newKnowledge', 'conclusions.learned', 'conclusions.advancements', 'conclusions.improvements',
    'conclusions.unresolved', 'conclusions.prevented', 'conclusions.state', 'conclusions.nextInvestigations')),
  answer text not null default '' check (length(answer) <= 50000),
  updated_by_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (project_id, question_key) -- so one question can never have two answers
);
create trigger touch before update on public.questionnaire_answers for each row execute function private.touch();

-- Same rules as every other table: no direct writes, and reading follows the questionnaire permission of the project.
alter table public.questionnaire_answers enable row level security;
revoke all on public.questionnaire_answers from public, anon, authenticated;

create function private.questionnaire_project_ids() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from unnest(private.visible_project_ids()) as id where private.grants_project(id, 'viewQuestionnaire')
$$;
create policy "answers of visible questionnaires" on public.questionnaire_answers for select to authenticated
  using (project_id = any ((select private.questionnaire_project_ids())::uuid[]));
grant select on public.questionnaire_answers to authenticated;

/*
 * Saves some answers of one project. p_answers is {question key: {"was": text last read, "answer": new text}}.
 * An answer somebody else changed in the meantime is not overwritten: it comes back under "conflicts" instead.
 * Keys that start with "project." are the project's own details, and need permission to edit the project.
 */
create function public.save_questionnaire_answers(p_project_id uuid, p_answers jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.checklist_requirements;
  p public.projects;
  question text;
  change jsonb;
  current_answer text;
  next_answer text;
  editor text;
  problems jsonb := '{}';
  saved jsonb := '{}';
  conflicts jsonb := '{}';
  has_changed boolean := false;
begin
  select * into r from public.checklist_requirements
    where project_id = p_project_id and is_questionnaire and item_number = 4 and position = 13; -- the Word questionnaire
  perform private.require_visible(private.can_view_requirement(r.id), 'questionnaire');
  perform private.require_allowed(private.document_can('requirement', r.id, 'upload'), 'You do not have permission to answer this questionnaire.');
  if jsonb_typeof(p_answers) is distinct from 'object' then perform private.fail('VALIDATION', 'There are no answers to save.'); end if;

  for question, change in select * from jsonb_each(p_answers) loop
    if jsonb_typeof(change -> 'answer') is distinct from 'string' or jsonb_typeof(change -> 'was') is distinct from 'string' then
      perform private.fail('VALIDATION', 'An answer could not be read. Reload the page and try again.');
    end if;
    next_answer := btrim(change ->> 'answer', E' \t\r\n');
    if question = 'project.name' and next_answer = '' then
      problems := problems || jsonb_build_object(question, 'Enter the project name.');
    elsif question in ('project.name', 'project.identificationCode', 'project.scienceCode') and length(next_answer) > 300 then
      problems := problems || jsonb_build_object(question, 'Use at most 300 characters.');
    elsif length(next_answer) > 50000 then
      problems := problems || jsonb_build_object(question, 'Use at most 50,000 characters.');
    end if;
  end loop;
  if problems <> '{}' then perform private.fail('VALIDATION', 'Check the highlighted answers.', problems); end if;
  if exists (select 1 from jsonb_object_keys(p_answers) k where k like 'project.%') then
    perform private.require_allowed(private.can_edit_project(p_project_id), 'You do not have permission to edit the project details.');
  end if;

  -- One save at a time per project, so two people can never both pass the comparison below.
  select * into p from public.projects where id = p_project_id for no key update;

  for question, change in select * from jsonb_each(p_answers) loop
    next_answer := btrim(change ->> 'answer', E' \t\r\n');
    current_answer := null;
    editor := null;
    if question like 'project.%' then
      current_answer := case question when 'project.name' then p.name when 'project.identificationCode' then p.identification_code
        when 'project.scienceCode' then p.science_code when 'project.overview' then p.description end;
      if current_answer is null then perform private.fail('VALIDATION', 'This question is not part of the questionnaire.'); end if;
    else
      select a.answer, u.name into current_answer, editor from public.questionnaire_answers a
        join public.profiles u on u.id = a.updated_by_id where a.project_id = p_project_id and a.question_key = question;
      current_answer := coalesce(current_answer, '');
    end if;

    if current_answer <> next_answer and current_answer <> (change ->> 'was') then
      conflicts := conflicts || jsonb_build_object(question, jsonb_build_object('answer', current_answer, 'editedBy', editor));
      continue;
    end if;
    if current_answer <> next_answer then
      has_changed := true;
      case question
        when 'project.name' then update public.projects set name = next_answer where id = p_project_id;
        when 'project.identificationCode' then update public.projects set identification_code = next_answer where id = p_project_id;
        when 'project.scienceCode' then update public.projects set science_code = next_answer where id = p_project_id;
        when 'project.overview' then update public.projects set description = next_answer where id = p_project_id;
        else
          begin
            insert into public.questionnaire_answers (project_id, question_key, answer, updated_by_id)
              values (p_project_id, question, next_answer, private.me())
              on conflict (project_id, question_key) do update set answer = excluded.answer, updated_by_id = excluded.updated_by_id;
          exception when check_violation then
            perform private.fail('VALIDATION', 'This question is not part of the questionnaire.');
          end;
      end case;
    end if;
    saved := saved || jsonb_build_object(question, next_answer);
  end loop;

  -- Answers save themselves while someone types, so the history gets one line per person and half hour, not hundreds.
  if has_changed and not exists (select 1 from public.activity_logs where project_id = p_project_id and actor_id = private.me()
    and action = 'questionnaire.updated' and created_at > now() - interval '30 minutes') then
    select * into p from public.projects where id = p_project_id;
    perform private.log('questionnaire.updated', 'checklistRequirement', r.id, 'updated the SR&ED questionnaire of ' || p.name, p.client_id, p.id, r.id);
  end if;
  return jsonb_build_object('saved', saved, 'conflicts', conflicts);
end $$;
revoke all on function public.save_questionnaire_answers(uuid, jsonb) from public, anon;
grant execute on function public.save_questionnaire_answers(uuid, jsonb) to authenticated;

-- Removing the checklist entry would hide its answers for good, so it is refused, as it is for an entry with documents.
create function private.keep_answered_questionnaire() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.questionnaire_answers where project_id = old.project_id and answer <> '') then
    perform private.fail('CONFLICT', 'This questionnaire has answers. Mark it Not Applicable instead.');
  end if;
  return old;
end $$;
create trigger keep_answered_questionnaire before delete on public.checklist_requirements for each row
  when (old.is_questionnaire and old.item_number = 4 and old.position = 13) execute function private.keep_answered_questionnaire();

/*
 * As before, plus questionnaire_answers. A read of the checklist also gets the keys of the answered questions, without
 * their text, because the checklist shows how far the questionnaire is.
 */
create or replace function public.read_data(p_tables text[], p_project_id uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  t text;
  rows jsonb;
  tables jsonb := '{}';
  filter text;
begin
  if private.me() is null then
    raise exception 'Your session has ended. Sign in again.' using detail = '{"code":"UNAUTHENTICATED"}';
  end if;
  foreach t in array p_tables loop
    if t <> all (array['profiles', 'role_permissions', 'clients', 'fiscal_years', 'projects', 'documentation_stages', 'employee_assignments',
      'project_ideas', 'checklist_requirements', 'documents', 'document_versions', 'notes', 'activity_logs', 'questionnaire_answers']) then
      raise exception 'Unknown table.';
    end if;
    filter := case
      when p_project_id is null then ''
      when t in ('documentation_stages', 'employee_assignments', 'checklist_requirements', 'documents', 'notes', 'activity_logs', 'questionnaire_answers') then ' where project_id = $1'
      when t = 'document_versions' then ' where document_id in (select coalesce(source_document_id, id) from public.documents where project_id = $1)'
      else '' end;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from public.%I', t) || filter
      || case when t = 'activity_logs' then ' order by created_at desc limit 5000) t' else ') t' end into rows using p_project_id;
    tables := tables || jsonb_build_object(t, rows);
  end loop;
  if 'checklist_requirements' = any (p_tables) and 'questionnaire_answers' <> all (p_tables) then
    select coalesce(jsonb_agg(jsonb_build_object('project_id', a.project_id, 'question_key', a.question_key)), '[]') into rows
      from public.questionnaire_answers a where a.answer <> '' and (p_project_id is null or a.project_id = p_project_id);
    tables := tables || jsonb_build_object('questionnaire_answers', rows);
  end if;
  return jsonb_build_object('access', private.access(), 'names', private.reference_names(), 'tables', tables);
end $$;

revoke all on function private.questionnaire_project_ids(), private.keep_answered_questionnaire() from public, anon, authenticated;
grant execute on function private.questionnaire_project_ids() to authenticated;
