-- Item 4, SR&ED Word questionnaire: three sections of eight questions, with word limits.
-- No row is changed or removed, and no table or column is dropped. Most questions keep the key they had, so their answers stay.
-- Answers to questions that are no longer asked stay in public.questionnaire_answers.
-- 1. questionnaire_answers accepts one more key, claim.previouslyClaimed.
-- 2. save_questionnaire_answers checks word limits, and also saves the dates of section 1 to the project and its fiscal year.
-- 3. People who may see a project's questionnaire can read the dates of its tax year, which section 1 shows.

alter table public.questionnaire_answers
  drop constraint questionnaire_answers_question_key_check,
  add constraint questionnaire_answers_question_key_check check (question_key in (
    'claim.previouslyClaimed',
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
    'conclusions.unresolved', 'conclusions.prevented', 'conclusions.state', 'conclusions.nextInvestigations'));

-- The same words as countWords in src/domain/validation.js: runs of anything but white space.
create function private.count_words(p_text text) returns integer language sql immutable set search_path = '' as $$
  select count(*)::integer from regexp_matches(p_text, '[^\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', 'g')
$$;

-- The same limits as src/config/questionnaire.js. Lines 242, 244 and 246 are the CRA's own limits.
create function private.answer_word_limit(p_question text) returns integer language sql immutable set search_path = '' as $$
  select case
    when p_question = 'uncertainties.attempted' then 350  -- line 242
    when p_question = 'experiments.performed' then 700    -- line 244
    when p_question = 'conclusions.advancements' then 350 -- line 246
    when p_question in ('project.overview', 'goal.objectives', 'challenges.limitations', 'standardMethods.limitations', 'approaches.considered',
      'approaches.hypotheses', 'experiments.design', 'experiments.baseline', 'shortcomings.unsuccessful', 'experiments.influence',
      'finalApproach.selected', 'conclusions.unresolved', 'conclusions.state') then 1000
  end
$$;

/*
 * Saves some answers of one project. p_answers is {question key: {"was": text last read, "answer": new text}}.
 * An answer somebody else changed in the meantime is not overwritten: it comes back under "conflicts" instead.
 * Keys that start with "project." are the project's own details, and need permission to edit the project. The two tax year
 * dates belong to its fiscal year, and need permission to manage fiscal years.
 */
create or replace function public.save_questionnaire_answers(p_project_id uuid, p_answers jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tax_year_keys constant text[] := array['project.taxYearStart', 'project.taxYearEnd'];
  date_keys constant text[] := tax_year_keys || array['project.startDate', 'project.completionDate'];
  r public.checklist_requirements;
  p public.projects;
  y public.fiscal_years;
  question text;
  change jsonb;
  current_answer text;
  next_answer text;
  next_date date;
  editor text;
  words integer;
  word_limit integer;
  overlap text;
  problems jsonb := '{}';
  saved jsonb := '{}';
  conflicts jsonb := '{}';
  has_changed boolean := false;
  has_changed_project boolean := false;
  has_changed_year boolean := false;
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
    words := private.count_words(next_answer);
    word_limit := private.answer_word_limit(question);
    if question = 'project.name' and next_answer = '' then
      problems := problems || jsonb_build_object(question, 'Enter the project name.');
    elsif question in ('project.name', 'project.identificationCode', 'project.scienceCode') and length(next_answer) > 300 then
      problems := problems || jsonb_build_object(question, 'Use at most 300 characters.');
    elsif question = 'claim.previouslyClaimed' and next_answer not in ('', 'Yes', 'No') then
      problems := problems || jsonb_build_object(question, 'Choose Yes or No.');
    elsif question = any (date_keys) and next_answer = '' and question <> 'project.completionDate' then
      problems := problems || jsonb_build_object(question, 'Choose a date.');
    elsif question = any (date_keys) and next_answer <> '' then
      next_date := private.pick_date(jsonb_build_object(question, next_answer), question);
      if next_date not between '1900-01-01' and '2199-12-31' or to_char(next_date, 'YYYY-MM-DD') <> next_answer then
        problems := problems || jsonb_build_object(question, 'Choose a valid date.');
      end if;
    elsif words > word_limit then
      problems := problems || jsonb_build_object(question, format('This answer has %s words. The limit is %s, so it was not saved.', words, word_limit));
    elsif length(next_answer) > 50000 then
      problems := problems || jsonb_build_object(question, 'Use at most 50,000 characters.');
    end if;
  end loop;
  if problems <> '{}' then perform private.fail('VALIDATION', 'Check the highlighted answers.', problems); end if;
  if exists (select 1 from jsonb_object_keys(p_answers) k where k like 'project.%' and k <> all (tax_year_keys)) then
    perform private.require_allowed(private.can_edit_project(p_project_id), 'You do not have permission to edit the project details.');
  end if;

  -- One save at a time per project, so two people can never both pass the comparison below.
  select * into p from public.projects where id = p_project_id for no key update;
  if p_answers ?| tax_year_keys then
    perform private.require_allowed(private.has_perm('fiscalYear.manage') and private.can_view_client(p.client_id), 'You do not have permission to change the tax year.');
    perform 1 from public.clients where id = p.client_id for update; -- as in save_fiscal_year, so years cannot overlap
  end if;
  select * into y from public.fiscal_years where id = p.fiscal_year_id;

  for question, change in select * from jsonb_each(p_answers) loop
    next_answer := btrim(change ->> 'answer', E' \t\r\n');
    current_answer := null;
    editor := null;
    if question like 'project.%' then
      current_answer := case question when 'project.name' then p.name when 'project.identificationCode' then p.identification_code
        when 'project.scienceCode' then p.science_code when 'project.overview' then p.description
        when 'project.taxYearStart' then to_char(y.start_date, 'YYYY-MM-DD') when 'project.taxYearEnd' then to_char(y.end_date, 'YYYY-MM-DD')
        when 'project.startDate' then to_char(p.start_date, 'YYYY-MM-DD')
        when 'project.completionDate' then coalesce(to_char(coalesce(p.completed_date, p.due_date), 'YYYY-MM-DD'), '') end;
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
      has_changed_year := has_changed_year or question = any (tax_year_keys);
      has_changed_project := has_changed_project or (question like 'project.%' and question <> all (tax_year_keys));
      case question
        when 'project.name' then p.name := next_answer;
        when 'project.identificationCode' then p.identification_code := next_answer;
        when 'project.scienceCode' then p.science_code := next_answer;
        when 'project.overview' then p.description := next_answer;
        when 'project.taxYearStart' then y.start_date := next_answer::date;
        when 'project.taxYearEnd' then y.end_date := next_answer::date;
        when 'project.startDate' then p.start_date := next_answer::date;
        when 'project.completionDate' then
          -- One question for two columns: the actual date once the project is finished, and the expected one until then.
          if p.completed_date is null then p.due_date := nullif(next_answer, '')::date;
          elsif next_answer = '' then perform private.invalid(question, 'This project is finished, so it needs a completion date.');
          else p.completed_date := next_answer::date; end if;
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

  -- Dates are checked and written together, because a new start may only fit the new end. A problem is reported on a question that was sent.
  if has_changed_project then
    if p.completed_date < p.start_date or p.due_date <= p.start_date then
      question := case when p_answers ? 'project.completionDate' then 'project.completionDate' else 'project.startDate' end;
      perform private.invalid(question, 'The completion date must be after the project start date.');
    end if;
    update public.projects set name = p.name, identification_code = p.identification_code, science_code = p.science_code, description = p.description,
      start_date = p.start_date, due_date = p.due_date, completed_date = p.completed_date where id = p_project_id;
  end if;
  if has_changed_year then
    question := case when p_answers ? 'project.taxYearEnd' then 'project.taxYearEnd' else 'project.taxYearStart' end;
    if y.end_date <= y.start_date then perform private.invalid(question, 'The tax year must end after it starts.'); end if;
    select label into overlap from public.fiscal_years
      where client_id = y.client_id and id <> y.id and y.start_date <= end_date and y.end_date >= start_date limit 1;
    if found then perform private.invalid(question, 'These dates overlap with ' || overlap || '.'); end if;
    update public.fiscal_years set start_date = y.start_date, end_date = y.end_date where id = y.id;
    perform private.log('fiscalYear.updated', 'fiscalYear', y.id, 'updated the fiscal year ' || y.label, y.client_id);
  end if;

  -- Answers save themselves while someone types, so the history gets one line per person and half hour, not hundreds.
  if has_changed and not exists (select 1 from public.activity_logs where project_id = p_project_id and actor_id = private.me()
    and action = 'questionnaire.updated' and created_at > now() - interval '30 minutes') then
    perform private.log('questionnaire.updated', 'checklistRequirement', r.id, 'updated the SR&ED questionnaire of ' || p.name, p.client_id, p.id, r.id);
  end if;
  return jsonb_build_object('saved', saved, 'conflicts', conflicts);
end $$;

-- As before, plus the dates of a tax year for people who may see the questionnaire of a project in it.
create or replace function private.reference_names() returns jsonb language sql stable security definer set search_path = '' as $$
  with visible as (select unnest(private.visible_project_ids()) as id),
  mine as (select p.* from public.projects p join visible v on v.id = p.id),
  people as (
    select private.me() as id
    union select manager_id from mine
    union select a.user_id from public.employee_assignments a join visible v on v.id = a.project_id
    union select n.author_id from public.notes n where private.can_view_note(n.id)
    union select unnest(array[d.reviewed_by_id, w.uploaded_by_id]) from public.documents d join visible v on v.id = d.project_id
      left join public.document_versions w on w.document_id = coalesce(d.source_document_id, d.id)
      where private.document_can(d.entity_type, d.entity_id, 'view')
    union select unnest(array[i.submitted_by_id, i.decided_by_id]) from public.project_ideas i where private.can_view_idea(i.id)
    union select l.actor_id from public.activity_logs l where private.can_view_activity(l.entity_type, l.entity_id, l.client_id, l.project_id, l.requirement_id))
  select jsonb_build_object(
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'jobTitle', job_title, 'roleId', role_id, 'status', status)), '[]')
      from public.profiles where private.me() is not null and (private.has_perm('employee.view') or id in (select id from people))),
    'clients', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]') from public.clients where id in (select client_id from mine)),
    'fiscalYears', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'clientId', f.client_id, 'label', f.label)
        || case when exists (select 1 from mine where fiscal_year_id = f.id and private.grants_project(mine.id, 'viewQuestionnaire'))
          then jsonb_build_object('startDate', f.start_date, 'endDate', f.end_date) else '{}' end), '[]')
      from public.fiscal_years f where f.id in (select fiscal_year_id from mine)),
    -- Only how many entries each stage has, so a hidden stage reads "Restricted" and not "Not applicable".
    'stageTotals', (select coalesce(jsonb_agg(jsonb_build_object('id', stage, 'total', total)), '[]') from (
      select r.documentation_stage_id as stage, count(*) as total from public.checklist_requirements r join visible v on v.id = r.project_id group by 1) t))
$$;

revoke all on function private.count_words(text), private.answer_word_limit(text) from public, anon, authenticated;
