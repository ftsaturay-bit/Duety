-- Agreeing on plan changes one by one. Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;

select plan(108);

-- leader a1, members b2 and c3, outsider d4
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'cora@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'dan@example.test');
update public.profiles set age_confirmed_at = now();
insert into public.projects (id, name, final_deadline, prof_email, approval_mode, created_by, invite_token) values
  ('11111111-1111-1111-1111-111111111111', 'Science fair', now() + interval '30 days',
   'prof@example.test', 'majority', '00000000-0000-0000-0000-0000000000a1', 'invite-token');
insert into public.members (project_id, user_id, role, accepted_at) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', 'leader', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c3', 'member', now());
select set_config('t.project', '11111111-1111-1111-1111-111111111111', true);

-- Short names, so the checks below stay readable.
create function pg_temp.act_as(p_who text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-0000-0000-0000000000' || p_who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.task(p_name text) returns uuid language sql as $$
  select current_setting('t.' || p_name)::uuid;
$$;
-- One person's list, e.g. 'Poster hours 3>4'. A no adds '(no)', owners show 2 letters.
create function pg_temp.changes(p_who text) returns text language sql as $$
  select coalesce(string_agg(title || ' ' || field
    || case field
      when 'hours' then ' ' || old_value || '>' || new_value
      when 'owner' then ' ' || coalesce(right(old_value, 2), 'open') || '>' || coalesce(right(new_value, 2), 'open')
      else '' end
    || case when refused then ' (no)' else '' end, ', ' order by title, field), '')
  from public.plan_changes where right(user_id::text, 2) = p_who;
$$;
-- Who agrees now, then whether the group does, e.g. 'a1,b2|true'.
create function pg_temp.agreed() returns text language sql as $$
  select coalesce((select string_agg(right(user_id::text, 2), ',' order by user_id) from public.plan_confirmations), '')
    || '|' || (plan_confirmed_at is not null) from public.projects;
$$;
-- The answer for the caller's current change.
create function pg_temp.answer(p_name text, p_field text, p_agree boolean) returns jsonb language sql as $$
  select jsonb_build_object('task_id', task_id, 'field', field, 'new_value', new_value, 'agree', p_agree)
  from public.plan_changes
  where user_id = auth.uid() and task_id = pg_temp.task(p_name) and field = p_field;
$$;
create function pg_temp.send(variadic p_answers jsonb[]) returns void language sql as $$
  select public.answer_plan_changes(pg_temp.task('project'), to_jsonb(p_answers));
$$;
create function pg_temp.send_all(p_agree boolean) returns void language sql as $$
  select public.answer_plan_changes(pg_temp.task('project'), coalesce(jsonb_agg(jsonb_build_object(
    'task_id', task_id, 'field', field, 'new_value', new_value, 'agree', p_agree)), '[]'))
  from public.plan_changes where user_id = auth.uid();
$$;

set local role authenticated;
select pg_temp.act_as('a1');
select set_config('t.poster', public.create_task(pg_temp.task('project'), 'Poster', 'M', 'medium', 3, now() + interval '10 days', '00000000-0000-0000-0000-0000000000b2')::text, true);
select set_config('t.report', public.create_task(pg_temp.task('project'), 'Report', 'M', 'medium', 3, now() + interval '20 days')::text, true);

-- Never agreed ----------------------------------------------------------------
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2'),
  'Poster added, Report added|Poster added, Report added', 'before the first yes, every task is new to everyone');
select is((select bool_and(first_time) from public.plan_changes), true, '...and marked as the first time');
select is(pg_temp.agreed(), '|false', 'making tasks is not agreeing for someone who never agreed');
select public.confirm_plan(pg_temp.task('project'));
select is(pg_temp.changes('a1'), '', 'confirming the plan leaves nothing to answer');
select pg_temp.act_as('b2');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'a1,b2|true', 'yes to every added task is agreeing, and 2 of 3 confirms the plan');
select is((select count(*)::int from public.activity_log where action = 'member_confirmed_plan'), 2, 'both are logged the same way');
select pg_temp.act_as('c3');
select public.confirm_plan(pg_temp.task('project'));
select is(pg_temp.agreed(), 'a1,b2,c3|true', 'everyone agrees');
select is((select count(*)::int from public.plan_changes), 0, 'and nobody has changes to answer');

-- An edit asks only the others ------------------------------------------------
select pg_temp.act_as('b2');
select public.set_task_hours(pg_temp.task('poster'), 5);
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2') || '|' || pg_temp.changes('c3'),
  'Poster hours 3>5||Poster hours 3>5', 'the others see old and new, the editor sees nothing');
select is(pg_temp.agreed(), 'b2|false', 'the editor keeps their confirmation and the plan reopens');
select is((select bool_or(first_time) from public.plan_changes), false, 'people who agreed before are not first timers');
select pg_temp.act_as('a1');
select public.set_task_hours(pg_temp.task('poster'), 4);
select is(pg_temp.changes('c3'), 'Poster hours 3>4', 'two edits show as one change');
select is(pg_temp.changes('b2'), 'Poster hours 5>4', 'the first editor is asked about the second edit');
select is(pg_temp.agreed(), 'a1|false', 'the second editor said yes to that field by changing it');
select public.set_task_hours(pg_temp.task('poster'), 3);
select is(pg_temp.changes('c3'), '', 'a value put back is no longer a change');
select is(pg_temp.agreed(), 'a1,c3|true', '...so the confirmation returns and with it the majority');
select is(pg_temp.changes('b2'), 'Poster hours 5>3', 'who agreed to the value in between is still asked');
select pg_temp.act_as('b2');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'a1,b2,c3|true', 'and agrees by saying yes');

select pg_temp.act_as('a1');
select public.update_task(pg_temp.task('poster'), 'Poster', 'S', 'medium', 3.00, (select deadline from public.tasks where id = pg_temp.task('poster')));
select public.update_task(pg_temp.task('poster'), 'Big poster', 'S', 'medium', 3, (select deadline from public.tasks where id = pg_temp.task('poster')));
select is((select count(*)::int from public.plan_changes) || pg_temp.agreed(), '0a1,b2,c3|true', 'a new title or size with the same hours asks nobody');
select public.update_task(pg_temp.task('poster'), 'Poster', 'S', 'medium', 3, (select deadline from public.tasks where id = pg_temp.task('poster')));

-- The editor's yes covers only their own field
select public.assign_task(pg_temp.task('poster'), '00000000-0000-0000-0000-0000000000c3');
select pg_temp.act_as('b2');
select public.set_task_hours(pg_temp.task('poster'), 5);
select is(pg_temp.changes('b2'), 'Poster owner b2>c3', 'editing the hours does not accept the new owner');
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('c3'),
  'Poster hours 3>5|Poster hours 3>5, Poster owner b2>c3', 'each person sees exactly what they did not do');
select is(pg_temp.agreed(), '|false', 'so nobody agrees');

-- Values do not depend on the session
select set_config('t.values', (select string_agg(new_value, ' ' order by user_id, field) from public.plan_changes), true);
set local timezone = 'Asia/Manila';
set local datestyle = 'SQL, DMY';
select is((select string_agg(new_value, ' ' order by user_id, field) from public.plan_changes), current_setting('t.values'), 'the values look the same in another time zone');
reset timezone;
reset datestyle;

-- Yes and no, one by one ------------------------------------------------------
select pg_temp.act_as('c3');
select pg_temp.send(pg_temp.answer('poster', 'owner', true));
select is(pg_temp.changes('c3'), 'Poster hours 3>5', 'a yes takes only that change off the list');
select is(pg_temp.agreed(), '|false', 'some yeses are not an agreement');
select pg_temp.send(pg_temp.answer('poster', 'hours', false));
select is(pg_temp.changes('c3'), 'Poster hours 3>5 (no)', 'a no stays on the list');
select is(pg_temp.agreed(), '|false', 'every change answered with one no is not an agreement');
select pg_temp.act_as('b2');
select is(pg_temp.changes('c3'), 'Poster hours 3>5 (no)', 'everyone sees who said no');
select pg_temp.send_all(true);
select pg_temp.act_as('a1');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'a1,b2|true', 'a no does not stop a majority');

-- The leader edits after a no, and one more change is waiting
select public.assign_task(pg_temp.task('report'), '00000000-0000-0000-0000-0000000000a1');
select pg_temp.act_as('c3');
select pg_temp.send(pg_temp.answer('report', 'owner', false));
select pg_temp.act_as('a1');
select public.set_task_hours(pg_temp.task('poster'), 4);
select is(pg_temp.changes('c3'), 'Poster hours 3>4, Report owner open>a1 (no)',
  'an edit after a no asks again about the new value; the other answer stays');
select is((select count(*)::int from public.plan_refusals), 1, 'the old no is gone');
select pg_temp.act_as('c3');
select pg_temp.send(pg_temp.answer('poster', 'hours', false));
select pg_temp.send(pg_temp.answer('poster', 'hours', true), pg_temp.answer('report', 'owner', true));
select is(pg_temp.changes('c3') || (select count(*) from public.plan_refusals), '0', 'a no can become a yes');
select is((select string_agg(right(user_id::text, 2), '') from public.plan_confirmations where user_id = auth.uid()), 'c3', 'yes to all is an agreement');
select pg_temp.act_as('b2');
select pg_temp.send_all(false);
select is(pg_temp.changes('b2'), 'Poster hours 5>4 (no), Report owner open>a1 (no)', 'no to all keeps both changes');
select pg_temp.act_as('a1');
select public.assign_task(pg_temp.task('report'), null);
select public.set_task_hours(pg_temp.task('poster'), 5);
select is(pg_temp.changes('b2'), '', 'undoing what was refused empties the list');
select is((select count(*)::int from public.plan_refusals), 0, '...and drops the nos');
select is((select count(*)::int from public.plan_confirmations where right(user_id::text, 2) = 'b2'), 1, '...and gives the confirmation back');
select pg_temp.act_as('c3');
select public.confirm_plan(pg_temp.task('project'));
select is(pg_temp.agreed(), 'a1,b2,c3|true', 'everyone agrees again');

-- Refused calls save nothing --------------------------------------------------
select pg_temp.act_as('a1');
select public.set_task_hours(pg_temp.task('poster'), 4);
select public.assign_task(pg_temp.task('report'), '00000000-0000-0000-0000-0000000000b2');
select pg_temp.act_as('c3');
select set_config('t.stale', jsonb_build_array(pg_temp.answer('report', 'owner', true), pg_temp.answer('poster', 'hours', true))::text, true);
select pg_temp.act_as('a1');
select public.set_task_hours(pg_temp.task('poster'), 6);
select pg_temp.act_as('c3');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), current_setting('t.stale')::jsonb) $$,
  'P0001', 'changes_outdated', 'an answer to an older value is refused');
select is(pg_temp.changes('c3'), 'Poster hours 5>6, Report owner open>b2', '...and the other answer in it is not saved');
select throws_ok($$ select pg_temp.send(jsonb_build_object('task_id', 'nope', 'field', 'hours', 'new_value', '6', 'agree', true)) $$,
  'P0001', 'changes_outdated', 'an unknown task is refused');
select throws_ok($$ select pg_temp.send(pg_temp.answer('poster', 'hours', true) || '{"field": "title"}') $$,
  'P0001', 'changes_outdated', 'an unknown field is refused');
select throws_ok($$ select pg_temp.send(pg_temp.answer('poster', 'hours', true) || '{"new_value": "6.0"}') $$,
  'P0001', 'changes_outdated', 'values are compared as exact text');
select throws_ok($$ select pg_temp.send(pg_temp.answer('poster', 'hours', true), pg_temp.answer('poster', 'hours', false)) $$,
  'P0001', 'answers_invalid', 'two answers to one change are refused');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), null) $$, 'P0001', 'answers_invalid', 'no answers at all is refused');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '{"agree": true}') $$, 'P0001', 'answers_invalid', 'an object is refused');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '[1, null, "x", []]') $$, 'P0001', 'answers_invalid', 'a list of other things is refused');
select throws_ok($$ select pg_temp.send(pg_temp.answer('poster', 'hours', true) - 'agree') $$, 'P0001', 'answers_invalid', 'a missing yes or no is refused');
select throws_ok($$ select pg_temp.send(pg_temp.answer('report', 'owner', true) - 'new_value') $$, 'P0001', 'answers_invalid', 'a missing value is refused');
select throws_ok($$ select pg_temp.send(pg_temp.answer('poster', 'hours', true) || '{"agree": "true"}') $$, 'P0001', 'answers_invalid', 'yes must be true or false');
select lives_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '[]') $$, 'an empty list is harmless');
select is(pg_temp.changes('c3') || ' ' || pg_temp.agreed(), 'Poster hours 5>6, Report owner open>b2 a1|false', 'none of these saved anything');

-- Added, removed, restored ----------------------------------------------------
select public.confirm_plan(pg_temp.task('project'));
select pg_temp.act_as('b2');
select public.confirm_plan(pg_temp.task('project'));
select pg_temp.act_as('a1');
select set_config('t.quiz', public.create_task(pg_temp.task('project'), 'Quiz', 'S', 'medium', 1, now() + interval '10 days', '00000000-0000-0000-0000-0000000000c3')::text, true);
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2'), '|Quiz added', 'a new task is one change, and none for who added it');
select is((select new_value from public.plan_changes where right(user_id::text, 2) = 'b2'),
  (select jsonb_build_object('owner', current_owner, 'hours', 1,
    'deadline', to_char(deadline at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
   from public.tasks where id = pg_temp.task('quiz')), 'it carries owner, hours and deadline together');
select pg_temp.act_as('b2');
select pg_temp.send(pg_temp.answer('quiz', 'added', false));
select set_config('t.stale', jsonb_build_array(pg_temp.answer('quiz', 'added', true))::text, true);
select pg_temp.act_as('c3');
select public.set_task_hours(pg_temp.task('quiz'), 2);
select is(pg_temp.changes('b2') || '|' || pg_temp.changes('c3') || '|' || pg_temp.changes('a1'), 'Quiz added|Quiz added|Quiz hours 1>2',
  'editing a new task asks again, and does not accept it for the editor');
select pg_temp.act_as('b2');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), current_setting('t.stale')::jsonb) $$,
  'P0001', 'changes_outdated', 'a yes to the new task as it was is refused');
select pg_temp.act_as('a1');
select public.remove_task(pg_temp.task('quiz'));
select is((select count(*)::int from public.plan_changes), 0, 'a task added and removed before anyone agreed is not shown');
select is(pg_temp.agreed(), 'a1,b2,c3|true', '...and everyone agrees again');

select public.remove_task(pg_temp.task('poster'));
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2') || '|' || pg_temp.changes('c3'), '|Poster removed|Poster removed',
  'a removed task is one change for the others');
select pg_temp.act_as('b2');
select pg_temp.send_all(true);
select pg_temp.act_as('c3');
select pg_temp.send_all(false);
select throws_ok($$ select public.restore_task(pg_temp.task('poster')) $$, 'P0001', 'not_leader', 'a member cannot restore a task');
select pg_temp.act_as('a1');
select throws_ok($$ select public.restore_task(gen_random_uuid()) $$, 'P0001', 'not_leader', 'an unknown task gives the same error');
select throws_ok($$ select public.restore_task(pg_temp.task('report')) $$, 'P0001', 'task_not_removed', 'only a removed task can be restored');
select public.restore_task(pg_temp.task('poster'));
select is((select status || '|' || right(current_owner::text, 2) from public.tasks where id = pg_temp.task('poster')), 'assigned|c3', 'a restored task goes back to its owner');
select is((select count(*)::int from public.activity_log where action = 'task_restored' and task_id = pg_temp.task('poster')), 1, 'restoring is logged');
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2') || '|' || pg_temp.changes('c3'), '|Poster added|',
  'only who agreed to the removal is asked about the restored task');
select is(pg_temp.agreed(), 'a1,c3|true', 'who refused the removal agrees again');
select pg_temp.act_as('b2');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'a1,b2,c3|true', 'and yes to the restored task is an agreement');

-- Someone else's change that the leader has not answered survives a restore
select public.set_task_hours(pg_temp.task('poster'), 2);
select pg_temp.act_as('a1');
select public.remove_task(pg_temp.task('poster'));
select public.restore_task(pg_temp.task('poster'));
select is(pg_temp.changes('a1'), 'Poster hours 6>2', 'removing and restoring does not accept what the leader was still asked');
select pg_temp.send_all(true);

-- The final deadline moved before the task's deadline
select public.remove_task(pg_temp.task('poster'));
select set_config('t.final', (select final_deadline from public.projects)::text, true);
set local role postgres;
update public.projects set final_deadline = now() + interval '5 days';
set local role authenticated;
select throws_ok($$ select public.restore_task(pg_temp.task('poster')) $$, 'P0001', 'deadline_after_final', 'a task due after the final deadline cannot be restored');
set local role postgres;
update public.projects set final_deadline = current_setting('t.final')::timestamptz;
set local role authenticated;

-- An empty plan cannot be agreed to
select public.remove_task(pg_temp.task('report'));
select pg_temp.act_as('b2');
select pg_temp.send_all(true);
select is(pg_temp.changes('b2') || pg_temp.agreed(), '|false', 'nobody agrees to a plan without tasks');
select pg_temp.act_as('a1');
select public.restore_task(pg_temp.task('report'));
select pg_temp.act_as('b2');
select public.confirm_plan(pg_temp.task('project'));
select pg_temp.act_as('c3');
select public.confirm_plan(pg_temp.task('project'));
select is(pg_temp.agreed(), 'a1,b2,c3|true', 'everyone agrees once there is a task again');

-- Submitted work can still be agreed to
select pg_temp.act_as('b2');
select public.set_task_hours(pg_temp.task('report'), 2);
set local role postgres;
update public.tasks set status = 'submitted' where id = pg_temp.task('report');
set local role authenticated;
select pg_temp.act_as('c3');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'b2,c3|true', 'a change is still answered after the work is submitted');
set local role postgres;
update public.tasks set status = 'assigned' where id = pg_temp.task('report');
set local role authenticated;
select pg_temp.act_as('a1');
select pg_temp.send_all(true);

-- Leaving and rejoining -------------------------------------------------------
select public.assign_task(pg_temp.task('report'), '00000000-0000-0000-0000-0000000000c3');
select pg_temp.act_as('c3');
select pg_temp.send_all(false);
select public.leave_project(pg_temp.task('project'));
select pg_temp.act_as('a1');
select is((select count(*)::int from public.plan_baselines where right(user_id::text, 2) = 'c3')
  + (select count(*)::int from public.plan_refusals where right(user_id::text, 2) = 'c3')
  + (select count(*)::int from public.plan_changes where right(user_id::text, 2) = 'c3'), 0, 'nothing is kept or asked of someone who left');
select is(pg_temp.changes('a1') || '|' || pg_temp.changes('b2'), 'Report owner c3>open|Report owner b2>open', 'the others are asked about the released task');
select public.restore_task(pg_temp.task('poster'));
select is((select status || coalesce(current_owner::text, '') from public.tasks where id = pg_temp.task('poster')), 'open', 'a restored task is open when its owner left');
select is(pg_temp.changes('a1'), 'Report owner c3>open', '...which is the leader''s own change');
select pg_temp.act_as('c3');
select public.accept_invite('invite-token');
select is(pg_temp.changes('c3'), 'Poster added, Report added', 'someone who rejoins sees every task as new');
select is((select bool_and(first_time) from public.plan_changes where user_id = auth.uid()), true, '...as someone who never agreed');

-- Who may read, write and call ------------------------------------------------
select throws_ok($$ insert into public.plan_baselines (project_id, user_id, task_id, hours, deadline) values (pg_temp.task('project'), auth.uid(), pg_temp.task('poster'), 1, now()) $$,
  '42501', null, 'a member cannot write a baseline');
select throws_ok($$ update public.plan_baselines set hours = 1 $$, '42501', null, 'a member cannot change a baseline');
select throws_ok($$ delete from public.plan_baselines $$, '42501', null, 'a member cannot delete a baseline');
select throws_ok($$ insert into public.plan_refusals (project_id, user_id, task_id, field) values (pg_temp.task('project'), auth.uid(), pg_temp.task('poster'), 'owner') $$,
  '42501', null, 'a member cannot write a refusal');
select throws_ok($$ update public.plan_refusals set field = 'hours' $$, '42501', null, 'a member cannot change a refusal');
select throws_ok($$ delete from public.plan_refusals $$, '42501', null, 'a member cannot delete a refusal');
select throws_ok($$ delete from public.plan_changes $$, '55000', null, 'a member cannot write to the list of changes');
-- Ana has 'Report owner' to answer; Cora does not
select throws_ok($$ select pg_temp.send(jsonb_build_object('task_id', pg_temp.task('report'), 'field', 'owner', 'new_value', null, 'agree', true)) $$,
  'P0001', 'changes_outdated', 'a member cannot answer someone else''s change');
select throws_ok($$ select public.save_editor_baseline() $$, '42501', null, 'the trigger function cannot be called directly');
select pg_temp.send_all(false);
select pg_temp.act_as('d4');
select is((select count(*)::int from public.plan_baselines), 0, 'an outsider sees no baselines');
select is((select count(*)::int from public.plan_refusals), 0, 'an outsider sees no refusals');
select is((select count(*)::int from public.plan_changes), 0, 'an outsider sees no changes');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '[]') $$, 'P0001', 'not_a_member', 'an outsider cannot answer');
select throws_ok($$ select public.answer_plan_changes(gen_random_uuid(), '[]') $$, 'P0001', 'not_a_member', 'an unknown project gives the same error');
select throws_ok($$ select public.restore_task(pg_temp.task('poster')) $$, 'P0001', 'not_leader', 'an outsider cannot restore');
set local role postgres;
select isnt((select count(*)::int from public.plan_refusals), 0, 'there were refusals to see');
update public.profiles set age_confirmed_at = null where email = 'dan@example.test';
set local role authenticated;
select throws_ok($$ select public.answer_plan_changes(gen_random_uuid(), '[]') $$, 'P0001', 'age_not_confirmed', 'answer_plan_changes needs a confirmed age');
select throws_ok($$ select public.restore_task(gen_random_uuid()) $$, 'P0001', 'age_not_confirmed', 'restore_task needs a confirmed age');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select 1 from public.plan_baselines $$, '42501', null, 'anon cannot read baselines');
select throws_ok($$ select 1 from public.plan_refusals $$, '42501', null, 'anon cannot read refusals');
select throws_ok($$ select 1 from public.plan_changes $$, '42501', null, 'anon cannot read changes');
select throws_ok($$ select public.answer_plan_changes(gen_random_uuid(), '[]') $$, '42501', null, 'anon cannot call answer_plan_changes');
select throws_ok($$ select public.restore_task(gen_random_uuid()) $$, '42501', null, 'anon cannot call restore_task');

-- Joining after the group agreed ------------------------------------------------
set local role postgres;
update public.profiles set age_confirmed_at = now();
delete from public.plan_refusals;
delete from public.plan_confirmations;
delete from public.plan_baselines;
insert into public.members (project_id, user_id, role)
values (pg_temp.task('project'), '00000000-0000-0000-0000-0000000000d4', 'member');
update public.members set left_at = null, accepted_at = coalesce(accepted_at, now())
where user_id <> '00000000-0000-0000-0000-0000000000d4';
set local role authenticated;
select pg_temp.act_as('a1');
select public.confirm_plan(pg_temp.task('project'));
select pg_temp.act_as('b2');
select public.confirm_plan(pg_temp.task('project'));
select is(pg_temp.agreed(), 'a1,b2|true', 'two of three agree');

select pg_temp.act_as('d4');
select is((select count(*)::int from public.plan_baselines) + (select count(*)::int from public.plan_changes), 0,
  'someone who has not accepted the invite sees nothing');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '[]') $$, 'P0001', 'not_a_member', '...and cannot answer');
set local role postgres;
update public.members set accepted_at = now() where user_id = '00000000-0000-0000-0000-0000000000d4';
set local role authenticated;
select is((select bool_and(first_time) from public.plan_changes where user_id = auth.uid()), true,
  'someone who joins late has never agreed');
select pg_temp.send_all(true);
select is(pg_temp.agreed(), 'a1,b2,d4|true', '...can still agree, and the group stays agreed');
select public.leave_project(pg_temp.task('project'));
select is((select count(*)::int from public.plan_baselines) + (select count(*)::int from public.plan_changes), 0,
  'someone who left sees nothing');
select throws_ok($$ select public.answer_plan_changes(pg_temp.task('project'), '[]') $$, 'P0001', 'not_a_member', '...and cannot answer');

select * from finish();
rollback;
