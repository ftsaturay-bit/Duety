-- Warnings: when they are due, who gets them, and who can see them.
-- Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;
-- Keeps the real timer out while this runs.
select pg_advisory_xact_lock(hashtext('run_warnings'));

select plan(72);

-- leader a1, members b2 and c3, joins later d4, outsider e5
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'cora@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'dan@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'eli@example.test');
update public.profiles set age_confirmed_at = now();

create function pg_temp.uid(p_who text) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-0000000000' || p_who)::uuid;
$$;
create function pg_temp.act_as(p_who text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', pg_temp.uid(p_who), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.id(p_name text) returns uuid language sql as $$
  select current_setting('t.' || p_name)::uuid;
$$;
-- A new project (t.project) with a1, b2 and c3, and a 4 hour task (t.task). Its
-- countdown starts now and its last safe start is p_gap from now.
create function pg_temp.setup(p_gap interval, p_owner text default 'b2') returns void language plpgsql as $$
declare
  v_project uuid := gen_random_uuid();
  v_task uuid := gen_random_uuid();
begin
  insert into public.projects (id, name, final_deadline, prof_email, approval_mode, created_by)
  values (v_project, 'Science fair', now() + interval '60 days', 'prof@example.test', 'majority', pg_temp.uid('a1'));
  insert into public.members (project_id, user_id, role, accepted_at)
  select v_project, pg_temp.uid(w), case w when 'a1' then 'leader' else 'member' end, now()
  from unnest(array['a1', 'b2', 'c3']) w;
  insert into public.tasks (id, project_id, title, first_owner, current_owner, size, difficulty,
    estimated_hours, agreed_hours, deadline, status)
  values (v_task, v_project, 'Poster', pg_temp.uid(p_owner), pg_temp.uid(p_owner), 'M', 'medium', 4, 4,
    now() + p_gap + interval '5 hours', case when p_owner is null then 'open' else 'assigned' end);
  perform set_config('t.project', v_project::text, true), set_config('t.task', v_task::text, true);
end;
$$;
-- Runs the timer this long from now. Returns the new notices, e.g. 'at_risk:a1,b2,c3'.
create function pg_temp.run(p_after interval) returns text language plpgsql as $$
declare
  v_before uuid[] := array(select id from public.notices);
begin
  perform public.run_warnings(now() + p_after);
  return coalesce((
    select string_agg(k.kind || ':' || k.who, ' ' order by k.kind) from (
      select n.kind, string_agg(right(n.user_id::text, 2), ',' order by n.user_id) as who
      from public.notices n
      where n.project_id = pg_temp.id('project') and n.id <> all (v_before)
      group by n.kind
    ) k), '-');
end;
$$;
create function pg_temp.log() returns text language sql as $$
  select coalesce(string_agg(action || ' ' || coalesce(actor_id::text, 'system') || ' ' || details, ', ' order by seq), '-')
  from public.activity_log where task_id = pg_temp.id('task') and action in ('task_nudge', 'task_group_alert', 'task_at_risk');
$$;
-- Did the statement start a new countdown?
create function pg_temp.restarts(p_sql text) returns boolean language plpgsql as $$
declare
  v_from timestamptz;
begin
  update public.tasks set warn_from = now() - interval '1 day' where id = pg_temp.id('task') returning warn_from into v_from;
  execute p_sql;
  return (select warn_from > v_from from public.tasks where id = pg_temp.id('task'));
end;
$$;
create function pg_temp.vote(p_who text, p_choice text, p_reason text default null) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_who);
  perform public.cast_vote(pg_temp.id('task'),
    (select submitted_at from public.tasks where id = pg_temp.id('task')), p_choice, p_reason);
end;
$$;
create function pg_temp.submit() returns void language plpgsql as $$
begin
  perform pg_temp.act_as('b2');
  perform public.submit_work(pg_temp.id('task'), '[{"kind":"link","url":"https://example.test/a"}]');
end;
$$;

-- When ------------------------------------------------------------------------------
create function pg_temp.times(p_gap interval) returns text language sql as $$
  select concat_ws(' ', extract(epoch from at_risk_at - nudge_at)::int / 3600,
    extract(epoch from at_risk_at - group_alert_at)::int / 3600, extract(epoch from at_risk_at - now())::int / 3600)
  from public.warning_times(now(), now() + p_gap + interval '5 hours', 4);
$$;
select is((select at_risk_at from public.warning_times('2026-03-01 00:00Z', '2026-03-10 12:00Z', 3)),
  '2026-03-10 08:15Z'::timestamptz, 'last safe start: the deadline minus 1.25 times the hours');
select is(pg_temp.times('100 hours'), '48 24 100', 'plenty of time: 48 and 24 hours before');
select is(pg_temp.times('72 hours'), '48 24 72', '72 hours: the same');
select is(pg_temp.times('36 hours'), '24 12 36', '36 hours: half the gaps');
select is(pg_temp.times('6 hours'), '4 2 6', '6 hours: a twelfth');
select is(pg_temp.times('0 hours'), null, 'no warnings when the last safe start is now');
select is(pg_temp.times('-1 hours'), null, '...or has passed');

-- A normal countdown ------------------------------------------------------------------
select pg_temp.setup('100 hours');
select is(pg_temp.run('51 hours 59 minutes'), '-', 'nothing before the nudge');
select is(pg_temp.run('52 hours'), 'nudge:b2', 'the nudge goes to the owner only');
select is(pg_temp.log(), '-', 'the nudge is not in the log');
select is(pg_temp.run('52 hours'), '-', 'running again sends nothing');
select is(pg_temp.run('75 hours 59 minutes'), '-', 'nothing before the group alert');
select is(pg_temp.run('76 hours'), 'group_alert:a1,b2,c3', 'the group alert goes to everyone, the owner too');
select is(pg_temp.log(), 'task_group_alert system {}', '...and in the log once, without a name');
select is(pg_temp.run('80 hours'), '-', 'nothing twice');
select is(pg_temp.run('100 hours'), 'at_risk:a1,b2,c3', 'at risk at the last safe start');
select is(pg_temp.run('104 hours'), '-', 'nothing twice');
select is(pg_temp.log(), 'task_group_alert system {}, task_at_risk system {}', 'one log row for each group warning');

-- The timer was down ------------------------------------------------------------------
select pg_temp.setup('100 hours');
select is(pg_temp.run('101 hours'), 'at_risk:a1,b2,c3', 'after an outage of days, only the latest warning');
select is(pg_temp.log(), 'task_at_risk system {}', '...in the log too');
select pg_temp.setup('100 hours');
select is(pg_temp.run('105 hours'), '-', 'nothing at the deadline');
select is(pg_temp.run('200 hours'), '-', '...or after it');

-- People -------------------------------------------------------------------------------
select pg_temp.setup('100 hours', null);
select is(pg_temp.run('52 hours'), '-', 'an open task has no nudge');
select is(pg_temp.run('76 hours'), 'group_alert:a1,b2,c3', '...but has the group alert');
insert into public.members (project_id, user_id, accepted_at) values (pg_temp.id('project'), pg_temp.uid('d4'), null);
select is(pg_temp.run('77 hours'), '-', 'someone who has not joined yet gets nothing');
update public.members set accepted_at = now() where project_id = pg_temp.id('project') and user_id = pg_temp.uid('d4');
select is(pg_temp.run('78 hours'), 'group_alert:d4', 'someone who joins gets the current warning');
select is(pg_temp.log(), 'task_group_alert system {}', '...without a second log row');
update public.members set left_at = now() where project_id = pg_temp.id('project') and user_id = pg_temp.uid('d4');
select is(pg_temp.run('79 hours'), '-', 'nobody new');
update public.members set left_at = null where project_id = pg_temp.id('project') and user_id = pg_temp.uid('d4');
select is(pg_temp.run('80 hours'), '-', 'someone who rejoins does not get it again');
update public.members set left_at = now() where project_id = pg_temp.id('project') and user_id = pg_temp.uid('d4');
select is(pg_temp.run('100 hours'), 'at_risk:a1,b2,c3', 'someone who left gets nothing');
select pg_temp.setup('100 hours');
update public.members set left_at = now() where project_id = pg_temp.id('project') and user_id = pg_temp.uid('b2');
update public.tasks set status = 'changes_requested', warn_from = now() where id = pg_temp.id('task');
update public.tasks set warn_from = now() where id = pg_temp.id('task');
select is(pg_temp.run('52 hours'), '-', 'no nudge for an owner who left');

-- Hours --------------------------------------------------------------------------------
select pg_temp.setup('100 hours');
select pg_temp.run('76 hours');
select pg_temp.act_as('b2');
select ok(not pg_temp.restarts($$ select public.set_task_hours(pg_temp.id('task'), 1) $$), 'new hours keep the countdown');
update public.tasks set warn_from = now() where id = pg_temp.id('task');
select is(pg_temp.run('77 hours'), '-', 'the times moved later: no milder warning after the group alert');
select is(pg_temp.run('80 hours'), '-', '...and the group alert is not repeated');
select is(pg_temp.run('103 hours 45 minutes'), 'at_risk:a1,b2,c3', '...but the next one comes at its new time');

-- What starts a new countdown ------------------------------------------------------------
select pg_temp.setup('100 hours');
select is((select warn_from from public.tasks where id = pg_temp.id('task')), now(), 'a new task counts from when it was added');
select pg_temp.act_as('a1');
select ok(not pg_temp.restarts($$ select public.update_task(pg_temp.id('task'), 'Big poster', 'L', 'hard', 6.25, now() + interval '105 hours') $$),
  'a new title, size and difficulty keep the countdown');
select ok(pg_temp.restarts($$ select public.update_task(pg_temp.id('task'), 'Big poster', 'L', 'hard', 6.25, now() + interval '200 hours') $$),
  'a new deadline restarts it');
select ok(pg_temp.restarts($$ select public.assign_task(pg_temp.id('task'), pg_temp.uid('c3')) $$), 'a new owner restarts it');
select ok(pg_temp.restarts($$ select public.assign_task(pg_temp.id('task'), null) $$), 'opening it restarts it');
select ok(pg_temp.restarts($$ select pg_temp.act_as('b2'); select public.pick_task(pg_temp.id('task')) $$), 'picking it restarts it');
select ok(not pg_temp.restarts($$ select pg_temp.submit() $$), 'submitting does not');
select ok(not pg_temp.restarts($$ update public.members set accepted_at = now() where project_id = pg_temp.id('project');
  insert into public.members (project_id, user_id, accepted_at) values (pg_temp.id('project'), pg_temp.uid('d4'), now());
  select pg_temp.vote('c3', 'approve') $$), 'a vote that decides nothing does not');
select ok(pg_temp.restarts($$ select pg_temp.vote('a1', 'changes', 'Fix the title') $$), 'being sent back restarts it');
select pg_temp.act_as('a1');
select public.assign_task(pg_temp.id('task'), null);
select public.remove_task(pg_temp.id('task'));
select ok(pg_temp.restarts($$ select public.restore_task(pg_temp.id('task')) $$), 'restoring an open task restarts it');

-- A new countdown warns again, and finished work does not ----------------------------------
select pg_temp.setup('100 hours');
select pg_temp.run('76 hours');
update public.tasks set current_owner = pg_temp.uid('c3') where id = pg_temp.id('task');
update public.tasks set warn_from = now() + interval '1 second' where id = pg_temp.id('task');
select is(pg_temp.run('77 hours'), 'group_alert:a1,b2,c3', 'a new countdown sends its own warnings');
select is(pg_temp.log(), 'task_group_alert system {}, task_group_alert system {}', '...and its own log row');
update public.tasks set status = 'submitted' where id = pg_temp.id('task');
select is(pg_temp.run('100 hours'), '-', 'submitted: nothing');
update public.tasks set status = 'approved' where id = pg_temp.id('task');
select is(pg_temp.run('100 hours'), '-', 'approved: nothing');
update public.tasks set status = 'removed' where id = pg_temp.id('task');
select is(pg_temp.run('100 hours'), '-', 'removed: nothing');
select pg_temp.setup('100 hours');
update public.tasks set status = 'changes_requested' where id = pg_temp.id('task');
update public.tasks set warn_from = now() + interval '100 hours' where id = pg_temp.id('task');
select is(pg_temp.run('101 hours'), '-', 'sent back after the last safe start: no timed warning');

-- One project fails -------------------------------------------------------------------------
select pg_temp.setup('100 hours');
select set_config('t.bad', current_setting('t.project'), true);
select pg_temp.setup('100 hours');
create function pg_temp.fail() returns trigger language plpgsql as $$ begin raise exception 'broken'; end; $$;
create trigger test_fail before insert on public.notices for each row
  when (new.project_id = current_setting('t.bad')::uuid) execute function pg_temp.fail();
set local client_min_messages = error;
select is(pg_temp.run('76 hours'), 'group_alert:a1,b2,c3', 'an error in one project does not stop another');
set local client_min_messages = warning;
select is((select count(*)::int from public.notices where project_id = pg_temp.id('bad')), 0, '...and saves nothing half done');
drop trigger test_fail on public.notices;
select pg_temp.run('77 hours');
select is((select count(*)::int from public.notices where project_id = pg_temp.id('bad')), 3, '...and the next run sends it');

-- Who can read what ---------------------------------------------------------------------------
select pg_temp.setup('100 hours');
select pg_temp.run('52 hours');
select pg_temp.run('76 hours');
select pg_temp.run('100 hours');
create function pg_temp.mine(p_who text) returns text language sql as $$
  select pg_temp.act_as(p_who);
  select coalesce(string_agg(kind || case when read_at is null then '' else ' read' end, ', ' order by created_at, id), '-')
  from public.notices where project_id = pg_temp.id('project');
$$;
select set_config('t.group', (select id::text from public.notices where project_id = pg_temp.id('project') and user_id = pg_temp.uid('b2') and kind = 'group_alert'), true);
select set_config('t.other', (select id::text from public.notices where project_id = pg_temp.id('project') and user_id = pg_temp.uid('c3') and kind = 'at_risk'), true);
-- The owner's row is left out: adding the task already marks it.
select is((select string_agg(xmax::text, ',') from public.members where project_id = pg_temp.id('project') and user_id <> pg_temp.uid('b2')),
  '0,0', 'sending warnings leaves no trace on the members rows');
set local role authenticated;
select is(pg_temp.mine('b2'), 'nudge, group_alert, at_risk', 'the owner sees all three');
select is(pg_temp.mine('a1'), 'group_alert, at_risk', 'the leader does not see the nudge');
select is(pg_temp.mine('e5'), '-', 'an outsider sees nothing');
select pg_temp.act_as('b2');
select public.mark_notices_read(pg_temp.id('other'));
select is(pg_temp.mine('b2'), 'nudge, group_alert, at_risk', 'someone else''s notice marks nothing');
select public.mark_notices_read(pg_temp.id('group'));
select is(pg_temp.mine('b2'), 'nudge read, group_alert read, at_risk', 'read up to the given one; the newer one stays unread');
select is(pg_temp.mine('c3'), 'group_alert, at_risk', '...and only your own');
select throws_ok($$ select warn_from from public.tasks $$, '42501', null, 'the countdown cannot be read');
select throws_ok($$ select warn_from from public.notices $$, '42501', null, '...nor on a notice');
select throws_ok($$ select email_status from public.notices $$, '42501', null, 'email fields cannot be read');
select throws_ok($$ update public.notices set read_at = null $$, '42501', null, 'notices cannot be changed directly');
select throws_ok($$ select public.run_warnings() $$, '42501', null, 'members cannot run the timer');
select throws_ok($$ select * from public.due_warnings(now()) $$, '42501', null, '...or ask what is due');
select throws_ok($$ select * from cron.job $$, '42501', null, '...or see the schedule');
set local role postgres;
update public.members set left_at = now() where project_id = pg_temp.id('project') and user_id = pg_temp.uid('c3');
set local role authenticated;
select is(pg_temp.mine('c3'), '-', 'someone who left sees none');

set local role anon;
select throws_ok($$ select id from public.notices $$, '42501', null, 'anon cannot read notices');
select throws_ok($$ select public.mark_notices_read(null) $$, '42501', null, 'anon cannot mark them');
set local role postgres;
select is((select schedule || ' ' || command from cron.job where jobname = 'run-warnings'),
  '*/10 * * * * select public.run_warnings()', 'the timer runs every 10 minutes');

select * from finish();
rollback;
