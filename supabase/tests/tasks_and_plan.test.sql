-- Tasks, plan confirmation, leaving and settings. Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;

select plan(183);

-- leader a1, members b2 and c3, outsider d4, pending e5, age not confirmed f6
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'cora@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'dan@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'eve@example.test'),
  ('00000000-0000-0000-0000-0000000000f6', 'fay@example.test');
update public.profiles set age_confirmed_at = now() where email <> 'fay@example.test';
insert into public.projects (id, name, final_deadline, prof_email, approval_mode, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'Science fair', now() + interval '30 days',
   'prof@example.test', 'majority', '00000000-0000-0000-0000-0000000000a1');
insert into public.members (project_id, user_id, role, accepted_at) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', 'leader', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c3', 'member', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000e5', 'member', null);
select set_config('t.project', '11111111-1111-1111-1111-111111111111', true);

-- Who may call ----------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.create_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  '42501', null, 'anon cannot call create_task');
select throws_ok($$ select public.update_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  '42501', null, 'anon cannot call update_task');
select throws_ok($$ select public.set_task_hours(gen_random_uuid(), 1) $$,
  '42501', null, 'anon cannot call set_task_hours');
select throws_ok($$ select public.assign_task(gen_random_uuid(), null) $$,
  '42501', null, 'anon cannot call assign_task');
select throws_ok($$ select public.pick_task(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call pick_task');
select throws_ok($$ select public.remove_task(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call remove_task');
select throws_ok($$ select public.confirm_plan(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call confirm_plan');
select throws_ok($$ select public.update_project_settings(gen_random_uuid(), now() + interval '10 days', 'p@example.test', 'leader') $$,
  '42501', null, 'anon cannot call update_project_settings');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated"}', true);
select throws_ok($$ select public.create_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'age_not_confirmed', 'create_task needs a confirmed age');
select throws_ok($$ select public.update_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'age_not_confirmed', 'update_task needs a confirmed age');
select throws_ok($$ select public.set_task_hours(gen_random_uuid(), 1) $$,
  'P0001', 'age_not_confirmed', 'set_task_hours needs a confirmed age');
select throws_ok($$ select public.assign_task(gen_random_uuid(), null) $$,
  'P0001', 'age_not_confirmed', 'assign_task needs a confirmed age');
select throws_ok($$ select public.pick_task(gen_random_uuid()) $$,
  'P0001', 'age_not_confirmed', 'pick_task needs a confirmed age');
select throws_ok($$ select public.remove_task(gen_random_uuid()) $$,
  'P0001', 'age_not_confirmed', 'remove_task needs a confirmed age');
select throws_ok($$ select public.confirm_plan(gen_random_uuid()) $$,
  'P0001', 'age_not_confirmed', 'confirm_plan needs a confirmed age');
select throws_ok($$ select public.update_project_settings(gen_random_uuid(), now() + interval '10 days', 'p@example.test', 'leader') $$,
  'P0001', 'age_not_confirmed', 'update_project_settings needs a confirmed age');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
select throws_ok($$ select public.create_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'create_task refuses an unknown id');
select throws_ok($$ select public.update_task(gen_random_uuid(), 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'update_task refuses an unknown id');
select throws_ok($$ select public.set_task_hours(gen_random_uuid(), 1) $$,
  'P0001', 'not_a_member', 'set_task_hours refuses an unknown id');
select throws_ok($$ select public.assign_task(gen_random_uuid(), null) $$,
  'P0001', 'not_leader', 'assign_task refuses an unknown id');
select throws_ok($$ select public.pick_task(gen_random_uuid()) $$,
  'P0001', 'not_a_member', 'pick_task refuses an unknown id');
select throws_ok($$ select public.remove_task(gen_random_uuid()) $$,
  'P0001', 'not_leader', 'remove_task refuses an unknown id');
select throws_ok($$ select public.confirm_plan(gen_random_uuid()) $$,
  'P0001', 'not_a_member', 'confirm_plan refuses an unknown id');
select throws_ok($$ select public.update_project_settings(gen_random_uuid(), now() + interval '10 days', 'p@example.test', 'leader') $$,
  'P0001', 'not_leader', 'update_project_settings refuses an unknown id');
select throws_ok($$ select public.is_active_member(gen_random_uuid(), gen_random_uuid()) $$,
  '42501', null, 'the internal helper is_active_member cannot be called directly');
select throws_ok($$ select public.lock_task(gen_random_uuid(), false) $$,
  '42501', null, 'the internal helper lock_task cannot be called directly');
select throws_ok($$ select public.check_task_deadline(gen_random_uuid(), now()) $$,
  '42501', null, 'the internal helper check_task_deadline cannot be called directly');
select throws_ok($$ select public.check_task_hours(1, now()) $$,
  '42501', null, 'the internal helper check_task_hours cannot be called directly');
select throws_ok($$ select public.logged_change('x', 1, 2) $$,
  '42501', null, 'the internal helper logged_change cannot be called directly');
select throws_ok($$ select public.reopen_plan(gen_random_uuid(), gen_random_uuid()) $$,
  '42501', null, 'the internal helper reopen_plan cannot be called directly');
select throws_ok($$ select public.confirm_plan_if_majority(gen_random_uuid()) $$,
  '42501', null, 'the internal helper confirm_plan_if_majority cannot be called directly');

-- create_task -----------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$ select public.confirm_plan(current_setting('t.project')::uuid) $$,
  'P0001', 'no_tasks', 'a plan with no tasks cannot be confirmed');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, '  ', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'title_invalid', 'blank title is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, repeat('x', 121), 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'title_invalid', 'long title is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'XL', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'size_invalid', 'unknown size is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', null, 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'size_invalid', 'missing size is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'extreme', 1, now() + interval '10 days') $$,
  'P0001', 'difficulty_invalid', 'unknown difficulty is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', null, now() + interval '10 days') $$,
  'P0001', 'hours_invalid', 'missing estimate is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 0, now() + interval '10 days') $$,
  'P0001', 'hours_invalid', 'an estimate of 0 is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 8.01, now() + interval '10 days') $$,
  'P0001', 'hours_over_limit', 'an estimate over 8 hours is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 'NaN', now() + interval '10 days') $$,
  'P0001', 'hours_over_limit', 'an estimate that is not a number is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now()) $$,
  'P0001', 'deadline_invalid', 'a deadline that is not in the future is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, null) $$,
  'P0001', 'deadline_invalid', 'missing deadline is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '31 days') $$,
  'P0001', 'deadline_after_final', 'a deadline after the final deadline is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 4, now() + interval '299 minutes') $$,
  'P0001', 'last_safe_start_passed', 'a task that no longer fits is refused');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days', '00000000-0000-0000-0000-0000000000d4') $$,
  'P0001', 'owner_not_member', 'an outsider cannot own a task');
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days', '00000000-0000-0000-0000-0000000000e5') $$,
  'P0001', 'owner_not_member', 'a pending person cannot own a task');
select set_config('t.poster', public.create_task(current_setting('t.project')::uuid, ' Poster ', 'M', 'hard', 3.75, now() + interval '10 days')::text, true);
select set_config('t.report', public.create_task(current_setting('t.project')::uuid, 'Report', 'L', 'medium', 5, now() + interval '30 days', '00000000-0000-0000-0000-0000000000b2')::text, true);
select is((select concat_ws('|', title, size, difficulty, estimated_hours, agreed_hours, status, coalesce(first_owner, current_owner)::text) from public.tasks where id = current_setting('t.poster')::uuid),
  'Poster|M|hard|3.75|3.75|open', 'an unowned task is open and agreed hours start as the estimate');
select is((select concat_ws('|', status, right(first_owner::text, 2), right(current_owner::text, 2)) from public.tasks where id = current_setting('t.report')::uuid),
  'assigned|b2|b2', 'an owned task is assigned and remembers its first owner');
select is((select count(*)::int from public.activity_log where action = 'task_created' and task_id in (current_setting('t.poster')::uuid, current_setting('t.report')::uuid)),
  2, 'creating is logged with the task');
select lives_ok($$ select public.create_task(current_setting('t.project')::uuid, 'Just fits', 'S', 'easy', 4, now() + interval '5 hours') $$, 'a task whose last safe start is right now is allowed');
select set_config('t.fits', (select id from public.tasks where title = 'Just fits')::text, true);
select public.remove_task(current_setting('t.fits')::uuid);

-- Permissions on an existing task ---------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'create_task refuses an outsider with the same error');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'update_task refuses an outsider with the same error');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'not_a_member', 'set_task_hours refuses an outsider with the same error');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'not_leader', 'assign_task refuses an outsider with the same error');
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'not_a_member', 'pick_task refuses an outsider with the same error');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'not_leader', 'remove_task refuses an outsider with the same error');
select throws_ok($$ select public.confirm_plan(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'confirm_plan refuses an outsider with the same error');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '10 days', 'p@example.test', 'leader') $$,
  'P0001', 'not_leader', 'update_project_settings refuses an outsider with the same error');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'create_task refuses a pending person with the same error');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'update_task refuses a pending person with the same error');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'not_a_member', 'set_task_hours refuses a pending person with the same error');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'not_leader', 'assign_task refuses a pending person with the same error');
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'not_a_member', 'pick_task refuses a pending person with the same error');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'not_leader', 'remove_task refuses a pending person with the same error');
select throws_ok($$ select public.confirm_plan(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'confirm_plan refuses a pending person with the same error');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '10 days', 'p@example.test', 'leader') $$,
  'P0001', 'not_leader', 'update_project_settings refuses a pending person with the same error');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select throws_ok($$ select public.create_task(current_setting('t.project')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'create_task refuses a member');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'not_leader', 'update_task refuses a member');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'not_leader', 'assign_task refuses a member');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'not_leader', 'remove_task refuses a member');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '10 days', 'p@example.test', 'leader') $$,
  'P0001', 'not_leader', 'update_project_settings refuses a member');
select throws_ok($$ update public.tasks set agreed_hours = 1 $$,
  '42501', null, 'a member cannot change tasks directly');
select throws_ok($$ insert into public.plan_confirmations (project_id, user_id) values (current_setting('t.project')::uuid, '00000000-0000-0000-0000-0000000000b2') $$,
  '42501', null, 'a member cannot insert a confirmation directly');

-- Confirming: 2 of 3 ----------------------------------------------------------
select public.confirm_plan(current_setting('t.project')::uuid);
select lives_ok($$ select public.confirm_plan(current_setting('t.project')::uuid) $$, 'confirming twice is harmless');
select is((select count(*)::int from public.plan_confirmations where project_id = current_setting('t.project')::uuid),
  1, 'confirming twice counts once');
select is((select count(*)::int from public.activity_log where action = 'member_confirmed_plan'),
  1, 'confirming twice is logged once');
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  false, '1 of 3 does not confirm the plan, and the pending person is not counted');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, '2 of 3 confirms the plan');
select is((select count(*)::int from public.activity_log where action = 'plan_confirmed' and actor_id is null),
  1, 'the confirmed plan is logged once');

-- What keeps the plan confirmed -----------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.update_task(current_setting('t.poster')::uuid, ' Big poster ', 'M', 'hard', 3.75, (select deadline from public.tasks where id = current_setting('t.poster')::uuid));
select is((select concat_ws('|', title) from public.tasks where id = current_setting('t.poster')::uuid),
  'Big poster', 'the leader renames a task');
select is((select count(*)::int from public.activity_log where action = 'task_updated' and details = '{"title": {"from": "Poster", "to": "Big poster"}}'),
  1, 'only what changed is logged');
select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'M', 'hard', 2, (select deadline from public.tasks where id = current_setting('t.poster')::uuid));
select is((select concat_ws('|', estimated_hours, agreed_hours) from public.tasks where id = current_setting('t.poster')::uuid),
  '3.75|3.75', 'an estimate without a new size or difficulty is ignored');
select public.set_task_hours(current_setting('t.poster')::uuid, 3.75);
select public.assign_task(current_setting('t.poster')::uuid, null);
select public.assign_task(current_setting('t.report')::uuid, '00000000-0000-0000-0000-0000000000b2');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select lives_ok($$ select public.pick_task(current_setting('t.report')::uuid) $$, 'picking a task you already have is harmless');
select is((select count(*)::int from public.activity_log where action in ('task_updated', 'task_hours_changed', 'task_assigned', 'task_picked')),
  1, 'calls that change nothing are not logged');
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'a new title and no-op calls keep the plan confirmed');
select is((select count(*)::int from public.plan_confirmations where project_id = current_setting('t.project')::uuid),
  2, '...and keep the confirmations');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 9) $$,
  'P0001', 'hours_over_limit', 'more than 8 agreed hours must be split');
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'a refused change keeps the plan confirmed');

-- What reopens the plan -------------------------------------------------------
select public.set_task_hours(current_setting('t.poster')::uuid, 8);
select is((select concat_ws('|', estimated_hours, agreed_hours) from public.tasks where id = current_setting('t.poster')::uuid),
  '3.75|8', 'any member can set the agreed hours, up to 8');
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|b2', 'changing the agreed hours reopens the plan and only the editor still agrees');
select is((select count(*)::int from public.activity_log where action = 'task_hours_changed' and details = '{"from": 3.75, "to": 8}'),
  1, 'the hours change is logged');
select is((select count(*)::int from public.activity_log where action = 'plan_reopened' and task_id = current_setting('t.poster')::uuid),
  1, 'reopening is logged with the task');
select public.set_task_hours(current_setting('t.poster')::uuid, 7);
select is((select count(*)::int from public.activity_log where action = 'plan_reopened'),
  1, 'changing a plan that is not confirmed does not log a reopening');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'the plan can be confirmed again');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, (select deadline from public.tasks where id = current_setting('t.poster')::uuid));
select is((select concat_ws('|', size, estimated_hours, agreed_hours) from public.tasks where id = current_setting('t.poster')::uuid),
  'S|1.25|1.25', 'a new size resets the agreed hours to the new estimate');
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'changing the size reopens the plan and only the editor still agrees');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, now() + interval '12 days');
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'changing the deadline reopens the plan and only the editor still agrees');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.assign_task(current_setting('t.poster')::uuid, '00000000-0000-0000-0000-0000000000c3');
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'assigning reopens the plan and only the editor still agrees');
select is((select concat_ws('|', status, right(first_owner::text, 2), right(current_owner::text, 2)) from public.tasks where id = current_setting('t.poster')::uuid),
  'assigned|c3|c3', 'the first person assigned becomes the first owner');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.assign_task(current_setting('t.poster')::uuid, null);
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'clearing the owner reopens the plan and only the editor still agrees');
select is((select concat_ws('|', status, right(first_owner::text, 2), current_owner::text) from public.tasks where id = current_setting('t.poster')::uuid),
  'open|c3', 'a cleared task is open and keeps its first owner');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select public.pick_task(current_setting('t.poster')::uuid);
select is((select (plan_confirmed_at is null) and not exists (select 1 from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  true, 'picking reopens the plan');
select is((select concat_ws('|', status, right(first_owner::text, 2), right(current_owner::text, 2)) from public.tasks where id = current_setting('t.poster')::uuid),
  'assigned|c3|b2', 'a member picks an open task; the first owner stays');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_not_open', 'the second person to pick a task is refused');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select set_config('t.extra', public.create_task(current_setting('t.project')::uuid, 'Extra', 'S', 'easy', 0.75, now() + interval '10 days', '00000000-0000-0000-0000-0000000000c3')::text, true);
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'adding a task reopens the plan and only the editor still agrees');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.remove_task(current_setting('t.extra')::uuid);
select is((select (plan_confirmed_at is null) || '|' || (select string_agg(right(user_id::text, 2), ',') from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  'true|a1', 'removing a task reopens the plan and only the editor still agrees');
select is((select concat_ws('|', status, right(first_owner::text, 2), current_owner::text) from public.tasks where id = current_setting('t.extra')::uuid),
  'removed|c3', 'a removed task is kept without a current owner');
select is((select count(*)::int from public.activity_log where action = 'task_removed' and task_id = current_setting('t.extra')::uuid and right(details ->> 'owner', 2) = 'c3'),
  1, 'removing is logged with the owner');
select is((select count(*)::int from public.activity_log where action = 'plan_reopened'),
  8, 'each reopening is logged once');

-- update_task and assign_task refusals ----------------------------------------
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, null, 'S', 'hard', 1.25, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'title_invalid', 'a missing title is refused when editing');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'XL', 'hard', 1.25, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'size_invalid', 'an unknown size is refused when editing');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', null, 1.25, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'difficulty_invalid', 'a missing difficulty is refused when editing');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'L', 'hard', null, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'hours_invalid', 'a new size needs an estimate');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'L', 'hard', 9, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'hours_over_limit', 'a new estimate over 8 is refused');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, now()) $$,
  'P0001', 'deadline_invalid', 'a new deadline must be in the future');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, null) $$,
  'P0001', 'deadline_invalid', 'a deadline cannot be cleared');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, now() + interval '31 days') $$,
  'P0001', 'deadline_after_final', 'a new deadline cannot be after the final one');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'S', 'hard', 1.25, now() + interval '1 hour') $$,
  'P0001', 'last_safe_start_passed', 'a new deadline that is too close is refused');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, '00000000-0000-0000-0000-0000000000d4') $$,
  'P0001', 'owner_not_member', 'a task cannot be assigned to an outsider');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, '00000000-0000-0000-0000-0000000000e5') $$,
  'P0001', 'owner_not_member', 'a task cannot be assigned to a pending person');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'hours_invalid', 'missing hours are refused');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 0) $$,
  'P0001', 'hours_invalid', '0 hours are refused');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, -1) $$,
  'P0001', 'hours_invalid', 'negative hours are refused');

-- Last safe start passed ------------------------------------------------------
set local role postgres;
update public.tasks set deadline = now() + interval '1 hour' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'last_safe_start_passed', 'hours that no longer fit are refused');
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Big poster', 'M', 'hard', 3.75, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$,
  'P0001', 'last_safe_start_passed', 'a new size that no longer fits is refused');
select lives_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 0.8) $$, 'hours that end exactly on the deadline are allowed');
set local role postgres;
update public.tasks set deadline = now() - interval '1 hour' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select lives_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'Late poster', 'S', 'hard', 1.25, (select deadline from public.tasks where id = current_setting('t.poster')::uuid)) $$, 'a late task can still be renamed');
select lives_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$, 'a late task can still be unassigned');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select lives_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$, 'a late task can still be picked');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

-- Submitted, approved and removed tasks ---------------------------------------
set local role postgres;
update public.tasks set status = 'submitted' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'task_locked', 'update_task refuses a task that is submitted');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'task_locked', 'set_task_hours refuses a task that is submitted');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'task_locked', 'assign_task refuses a task that is submitted');
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'pick_task refuses a task that is submitted');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'remove_task refuses a task that is submitted');
set local role postgres;
update public.tasks set status = 'approved' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'task_locked', 'update_task refuses a task that is approved');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'task_locked', 'set_task_hours refuses a task that is approved');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'task_locked', 'assign_task refuses a task that is approved');
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'pick_task refuses a task that is approved');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'remove_task refuses a task that is approved');
set local role postgres;
update public.tasks set status = 'removed' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select throws_ok($$ select public.update_task(current_setting('t.poster')::uuid, 'X', 'S', 'easy', 1, now() + interval '10 days') $$,
  'P0001', 'task_locked', 'update_task refuses a task that is removed');
select throws_ok($$ select public.set_task_hours(current_setting('t.poster')::uuid, 1) $$,
  'P0001', 'task_locked', 'set_task_hours refuses a task that is removed');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, null) $$,
  'P0001', 'task_locked', 'assign_task refuses a task that is removed');
select throws_ok($$ select public.pick_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'pick_task refuses a task that is removed');
select throws_ok($$ select public.remove_task(current_setting('t.poster')::uuid) $$,
  'P0001', 'task_locked', 'remove_task refuses a task that is removed');
set local role postgres;
update public.tasks set status = 'changes_requested' where id = current_setting('t.poster')::uuid;
set local role authenticated;

-- Settings --------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), ' prof@example.test ', 'majority');
select is((select count(*)::int from public.activity_log where action = 'project_settings_changed'),
  0, 'unchanged settings are not logged');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, null, 'prof@example.test', 'majority') $$,
  'P0001', 'deadline_invalid', 'the final deadline cannot be cleared');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now(), 'prof@example.test', 'majority') $$,
  'P0001', 'deadline_invalid', 'a new final deadline must be in the future');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, 'infinity', 'prof@example.test', 'majority') $$,
  'P0001', 'deadline_invalid', 'an endless final deadline is refused');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '29 days', 'prof@example.test', 'majority') $$,
  'P0001', 'deadline_before_tasks', 'the final deadline cannot be before a task deadline');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'nope', 'majority') $$,
  'P0001', 'prof_email_invalid', 'a bad email is refused');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), null, 'majority') $$,
  'P0001', 'prof_email_invalid', 'a missing email is refused');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'prof@example.test', null) $$,
  'P0001', 'approval_invalid', 'a missing approval mode is refused');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'prof@example.test', 'count') $$,
  'P0001', 'approval_invalid', 'count mode needs a number');
select throws_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'prof@example.test', 'leader', 2) $$,
  'P0001', 'approval_invalid', 'a number without count mode is refused');
select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'new@example.test', 'count', 2);
select is((select prof_email || '|' || approval_mode || '|' || approval_count from public.projects),
  'new@example.test|count|2', 'the leader changes the settings after people joined');
select is((select details from public.activity_log where action = 'project_settings_changed'),
  '{"prof_email": {"from": "prof@example.test", "to": "new@example.test"},
    "approval_mode": {"from": "majority", "to": "count"},
    "approval_count": {"from": null, "to": 2}}'::jsonb, 'old and new values are logged only for what changed');
select lives_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '40 days', 'new@example.test', 'leader') $$, 'the leader moves the final deadline');
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'changing settings keeps the plan confirmed');
set local role postgres;
update public.projects set final_deadline = now() - interval '1 day';
set local role authenticated;
select lives_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, (select final_deadline from public.projects), 'prof@example.test', 'majority') $$, 'a final deadline that has passed does not block the other settings');
set local role postgres;
update public.tasks set status = 'approved' where id = current_setting('t.report')::uuid;
update public.tasks set deadline = now() + interval '2 days' where id = current_setting('t.poster')::uuid;
set local role authenticated;
select lives_ok($$ select public.update_project_settings(current_setting('t.project')::uuid, now() + interval '3 days', 'prof@example.test', 'majority') $$, 'a finished task does not block an earlier final deadline');
set local role postgres;
update public.projects set final_deadline = now() + interval '30 days';
update public.tasks set status = 'assigned' where id = current_setting('t.report')::uuid;
set local role authenticated;
select throws_ok($$ update public.projects set final_deadline = now() $$,
  '42501', null, 'the leader cannot update final_deadline directly');
select throws_ok($$ update public.projects set prof_email = 'x@example.test' $$,
  '42501', null, 'the leader cannot update prof_email directly');
select throws_ok($$ update public.projects set approval_mode = 'leader' $$,
  '42501', null, 'the leader cannot update approval_mode directly');
select throws_ok($$ update public.projects set approval_count = 1 $$,
  '42501', null, 'the leader cannot update approval_count directly');
select lives_ok($$ update public.projects set name = 'Science expo' $$, 'the leader can still rename the project');

-- Leaving ---------------------------------------------------------------------
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'the plan is confirmed before anyone leaves');
set local role postgres;
update public.tasks set status = 'submitted' where id = current_setting('t.report')::uuid;
set local role authenticated;
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'leader_cannot_leave', 'the leader still cannot leave');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select lives_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$, 'a member with tasks can leave');
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'leaving twice is refused');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select concat_ws('|', status, right(first_owner::text, 2), current_owner::text) from public.tasks where id = current_setting('t.poster')::uuid),
  'open|c3', 'the unfinished task is open again and keeps its first owner');
select is((select concat_ws('|', status, right(current_owner::text, 2)) from public.tasks where id = current_setting('t.report')::uuid),
  'submitted|b2', 'submitted work stays with the person who left');
select is((select count(*)::int from public.activity_log where action = 'task_released' and task_id = current_setting('t.poster')::uuid and right(details ->> 'from', 2) = 'b2'),
  1, 'the released task is logged');
select is((select count(*)::int from public.activity_log where action = 'task_released'),
  1, 'only the unfinished task is released');
select is((select (plan_confirmed_at is null) and not exists (select 1 from public.plan_confirmations) from public.projects where id = current_setting('t.project')::uuid),
  true, 'leaving with an unfinished task reopens the plan');
select throws_ok($$ select public.assign_task(current_setting('t.poster')::uuid, '00000000-0000-0000-0000-0000000000b2') $$,
  'P0001', 'owner_not_member', 'someone who left cannot be assigned');

-- 2 members left: 1 of 2 is not enough
select public.confirm_plan(current_setting('t.project')::uuid);
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  false, '1 of 2 does not confirm the plan');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);
select lives_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$, 'a member without tasks can leave');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'the plan is recounted when a member without tasks leaves');

-- Ben comes back, confirms, and leaves with nothing to release
set local role postgres;
update public.members set left_at = null where user_id = '00000000-0000-0000-0000-0000000000b2';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select public.confirm_plan(current_setting('t.project')::uuid);
select is((select count(*)::int from public.plan_confirmations where project_id = current_setting('t.project')::uuid),
  2, 'a late confirmation is still recorded');
select public.leave_project(current_setting('t.project')::uuid);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select plan_confirmed_at is not null from public.projects where id = current_setting('t.project')::uuid),
  true, 'a confirmed plan stays confirmed when nothing is released');
select is((select count(*)::int from public.plan_confirmations where project_id = current_setting('t.project')::uuid),
  1, 'the confirmation of the person who left is removed');
select is((select count(*)::int from public.activity_log where action = 'plan_confirmed'),
  10, 'the plan is logged as confirmed once per majority');

select * from finish();
rollback;
