-- Warning emails: when they go out, to whom, what is dropped, and who can touch them.
-- Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;
-- Keeps the real timer out while this runs.
select pg_advisory_xact_lock(hashtext('run_warnings'));
delete from public.email_tries;
update public.notices set email_status = 'dropped' where email_status in ('waiting', 'claimed');
delete from vault.secrets where name in ('warning_email_site', 'warning_email_secret');

select plan(70);

-- leader a1, members b2 and c3
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'cora@example.test');

create function pg_temp.uid(p_who text) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-0000000000' || p_who)::uuid;
$$;
-- This time in Manila, tomorrow. The hour may be above 23, for the day after.
create function pg_temp.at(p_time interval) returns timestamptz language sql as $$
  select (date_trunc('day', now() at time zone 'Asia/Manila') + interval '1 day' + p_time) at time zone 'Asia/Manila';
$$;
create function pg_temp.id(p_name text) returns uuid language sql as $$
  select current_setting('t.' || p_name)::uuid;
$$;
-- A 4 hour task of b2, due in 10 days, in the project of the last setup().
create function pg_temp.task(p_title text) returns void language plpgsql as $$
declare
  v_task uuid := gen_random_uuid();
begin
  insert into public.tasks (id, project_id, title, first_owner, current_owner, size, difficulty,
    estimated_hours, agreed_hours, deadline, status)
  values (v_task, pg_temp.id('project'), p_title, pg_temp.uid('b2'), pg_temp.uid('b2'), 'M', 'medium', 4, 4,
    now() + interval '10 days', 'assigned');
  perform set_config('t.task', v_task::text, true);
end;
$$;
-- A new project with a1, b2 and c3 and one task. Earlier notices stop waiting.
create function pg_temp.setup() returns void language plpgsql as $$
declare
  v_project uuid := gen_random_uuid();
begin
  update public.notices set email_status = 'dropped' where email_status in ('waiting', 'claimed');
  insert into public.projects (id, name, final_deadline, prof_email, approval_mode, created_by)
  values (v_project, 'Science fair', now() + interval '60 days', 'prof@example.test', 'majority', pg_temp.uid('a1'));
  insert into public.members (project_id, user_id, role, accepted_at)
  select v_project, pg_temp.uid(w), case w when 'a1' then 'leader' else 'member' end, now()
  from unnest(array['a1', 'b2', 'c3']) w;
  perform set_config('t.project', v_project::text, true);
  perform pg_temp.task('Poster');
end;
$$;
-- Puts a warning about the last task in someone's bell.
create function pg_temp.warn(p_who text, p_kind text, p_at interval default '11 hours 55 minutes') returns void language sql as $$
  insert into public.notices (project_id, task_id, user_id, kind, warn_from, created_at)
  select t.project_id, t.id, pg_temp.uid(p_who), p_kind, t.warn_from, pg_temp.at(p_at)
  from public.tasks t where t.id = pg_temp.id('task');
$$;
-- Claims and lists the emails, e.g. 'ben: nudge Poster, at_risk Script'.
create function pg_temp.claim(p_at interval default '12 hours', p_limit integer default 100) returns text language sql as $$
  select coalesce(string_agg(split_part(c.address, '@', 1) || ': ' || (
    select string_agg(i ->> 'kind' || ' ' || (i -> 'task' ->> 'title'), ', ' order by i -> 'task' ->> 'title')
    from jsonb_array_elements(c.items) i
  ), ' | ' order by c.address), '-')
  from public.claim_warning_emails(p_limit, pg_temp.at(p_at)) c;
$$;
-- The email state of the last task's notices, e.g. 'nudge dropped 0'.
create function pg_temp.state() returns text language sql as $$
  select string_agg(concat_ws(' ', kind, email_status, email_attempts), ', ' order by kind, email_status)
  from public.notices where task_id = pg_temp.id('task');
$$;
create function pg_temp.finish(p_result text) returns void language sql as $$
  select public.finish_warning_email(email_id, p_result) from public.notices
  where task_id = pg_temp.id('task') and email_id is not null;
$$;

-- Quiet hours ------------------------------------------------------------------------
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge', '21 hours 55 minutes');
select is(pg_temp.claim('22 hours'), '-', 'nothing at 10 PM');
select is(pg_temp.claim('24 hours'), '-', '...or at midnight');
select is(pg_temp.claim('30 hours 59 minutes 59 seconds'), '-', '...or just before 7 AM');
select is(pg_temp.state(), 'nudge waiting 0', '...and it keeps waiting');
select is(pg_temp.claim('31 hours'), 'ben: nudge Poster', '7 AM sends it');
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge', '21 hours 55 minutes');
select is(pg_temp.claim('21 hours 59 minutes 59 seconds'), 'ben: nudge Poster', 'so does just before 10 PM');

-- One email per person ------------------------------------------------------------------
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge', '23 hours'), pg_temp.warn('a1', 'group_alert', '25 hours'),
  pg_temp.warn('b2', 'group_alert', '25 hours'), pg_temp.warn('c3', 'group_alert', '25 hours');
select pg_temp.task('Script');
select pg_temp.warn('b2', 'nudge', '26 hours');
select is(pg_temp.claim('31 hours'), 'ana: group_alert Poster | ben: group_alert Poster, nudge Script | cora: group_alert Poster',
  'the night in one email each, with only the latest warning per task');
select is(pg_temp.claim('31 hours 10 minutes'), '-', 'claimed ones are not given again');
select pg_temp.setup();
select pg_temp.warn('a1', 'group_alert'), pg_temp.warn('b2', 'group_alert'), pg_temp.warn('b2', 'nudge');
select pg_temp.task('Script');
select pg_temp.warn('b2', 'nudge');
select is(pg_temp.claim('12 hours', 1), 'ana: group_alert Poster', 'the limit counts people');
select is(pg_temp.claim('12 hours', 1), 'ben: group_alert Poster, nudge Script', '...and never splits one person''s warnings');
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge');
update public.notices set read_at = now() where task_id = pg_temp.id('task');
select is((select items from public.claim_warning_emails(1, pg_temp.at('12 hours'))),
  (select jsonb_build_array(jsonb_build_object('kind', 'nudge', 'project', 'Science fair', 'task', jsonb_build_object(
    'title', 'Poster', 'agreed_hours', agreed_hours, 'deadline', deadline, 'status', 'assigned', 'current_owner', current_owner)))
   from public.tasks where id = pg_temp.id('task')), 'what the site gets, also for a warning already read in the bell');

-- What no longer matters -------------------------------------------------------------------
-- Sets up a warning, runs the change, and says what happens to it.
create function pg_temp.after(p_kind text, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.setup();
  if p_kind = 'at_risk' then
    update public.tasks set deadline = pg_temp.at('16 hours') where id = pg_temp.id('task');
  end if;
  perform pg_temp.warn('b2', p_kind);
  execute replace(p_sql, 'TASK', 'where id = pg_temp.id(''task'')');
  return pg_temp.claim() || ' / ' || pg_temp.state();
end;
$$;
select is(pg_temp.after('nudge', 'select 1'), 'ben: nudge Poster / nudge claimed 1', 'nothing changed: sent');
select is(pg_temp.after('at_risk', 'select 1'), 'ben: at_risk Poster / at_risk claimed 1', 'still at risk: sent');
select is(pg_temp.after('group_alert', $$ update public.tasks set status = 'submitted' TASK $$), '- / group_alert dropped 0', 'submitted: dropped');
select is(pg_temp.after('group_alert', $$ update public.tasks set status = 'approved' TASK $$), '- / group_alert dropped 0', 'approved: dropped');
select is(pg_temp.after('group_alert', $$ update public.tasks set status = 'removed' TASK $$), '- / group_alert dropped 0', 'removed: dropped');
select is(pg_temp.after('nudge', $$ update public.tasks set current_owner = pg_temp.uid('c3') TASK $$), '- / nudge dropped 0', 'a new owner: dropped');
select is(pg_temp.after('nudge', $$ alter table public.tasks disable trigger tasks_restart_warnings;
  update public.tasks set current_owner = pg_temp.uid('c3') TASK; alter table public.tasks enable trigger tasks_restart_warnings $$),
  '- / nudge dropped 0', '...even without a new countdown');
select is(pg_temp.after('group_alert', $$ update public.tasks set deadline = deadline + interval '1 day' TASK $$), '- / group_alert dropped 0', 'a new deadline: dropped');
select is(pg_temp.after('group_alert', $$ update public.tasks set status = 'changes_requested' TASK $$), '- / group_alert dropped 0', 'sent back: dropped');
select is(pg_temp.after('at_risk', $$ update public.tasks set deadline = pg_temp.at('12 hours') TASK;
  update public.notices set warn_from = (select warn_from from public.tasks TASK) where task_id = pg_temp.id('task') $$),
  '- / at_risk dropped 0', 'the deadline has passed: dropped');
select is(pg_temp.after('at_risk', $$ update public.tasks set agreed_hours = 1 TASK $$), '- / at_risk waiting 0', 'not at risk anymore: waits');
select is(pg_temp.claim('14 hours 44 minutes'), '-', '...until it is again');
select is(pg_temp.claim('14 hours 45 minutes'), 'ben: at_risk Poster', '...and then goes out');
select is(pg_temp.after('at_risk', $$ select pg_temp.warn('b2', 'group_alert'); update public.tasks set agreed_hours = 1 TASK $$),
  'ben: group_alert Poster / at_risk waiting 0, group_alert claimed 1', '...the milder one goes out meanwhile');
select pg_temp.finish('sent');
select is(pg_temp.claim('14 hours 45 minutes'), 'ben: at_risk Poster', '...and the later one follows');
select is(pg_temp.after('at_risk', $$ update public.tasks set agreed_hours = 1 TASK;
  update public.notices set created_at = created_at - interval '1 day' where task_id = pg_temp.id('task') $$), '- / at_risk waiting 0', 'age does not drop it while it waits for that');
select is(pg_temp.after('at_risk', $$ update public.tasks set agreed_hours = 1, status = 'submitted' TASK $$), '- / at_risk dropped 0', '...but finished work does');
select is(pg_temp.after('group_alert', $$ update public.members set left_at = now()
  where project_id = pg_temp.id('project') and user_id = pg_temp.uid('b2') $$), '- / group_alert dropped 0', 'someone who left: dropped');
select is(pg_temp.after('group_alert', $$ update auth.users set email = null where id = pg_temp.uid('b2') $$), '- / group_alert dropped 0', 'no address: dropped');
update auth.users set email = 'ben@example.test' where id = pg_temp.uid('b2');
select pg_temp.setup();
select pg_temp.warn('b2', 'group_alert');
select pg_temp.claim();
select pg_temp.finish('sent');
select pg_temp.warn('b2', 'nudge');
select is(pg_temp.claim('12 hours 10 minutes'), '-', 'a milder warning never follows a later one');

-- Old ones, for when emails are switched on
select pg_temp.setup();
select pg_temp.warn('a1', 'group_alert', '0 hours'), pg_temp.warn('b2', 'group_alert', '1 second');
select is(pg_temp.claim('12 hours'), 'ben: group_alert Poster', 'nothing 12 hours old or older');

-- Results -------------------------------------------------------------------------------------
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge');
select pg_temp.claim();
select pg_temp.finish('refused');
select is(pg_temp.state(), 'nudge waiting 1', 'refused: waits for another try');
select is(pg_temp.claim('12 hours 10 minutes'), 'ben: nudge Poster', '...which it gets');
select pg_temp.finish('refused');
select pg_temp.claim('12 hours 20 minutes');
select pg_temp.finish('refused');
select is(pg_temp.state(), 'nudge failed 3', '...but not after the third');
select is(pg_temp.claim('12 hours 30 minutes'), '-', '...so there is no fourth');
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge');
select pg_temp.claim();
select pg_temp.finish('unclear');
select is(pg_temp.state(), 'nudge failed 1', 'unclear: never again');
select pg_temp.finish('refused');
select is(pg_temp.state(), 'nudge failed 1', 'a late report changes nothing');
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge');
select set_config('t.tries', (select count(*)::text from public.email_tries), true);
select pg_temp.claim();
select throws_ok($$ select pg_temp.finish('other') $$, '23502', null, 'an unknown result is an error');
select pg_temp.finish('untried');
select is(pg_temp.state(), 'nudge waiting 0', 'untried: as if never claimed');
select is((select count(*)::text from public.email_tries), current_setting('t.tries'), '...for the daily limit too');
select pg_temp.claim('12 hours 10 minutes');
select pg_temp.finish('sent');
select is(pg_temp.state(), 'nudge sent 1', 'sent');

-- The site stopped halfway
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge', '21 hours');
select pg_temp.claim('21 hours 59 minutes');
select public.request_warning_emails(pg_temp.at('22 hours 4 minutes'));
select is(pg_temp.state(), 'nudge claimed 1', 'a claim gets 5 minutes');
select public.request_warning_emails(pg_temp.at('22 hours 5 minutes'));
select is(pg_temp.state(), 'nudge failed 1', '...then ends as failed, also at night');

-- 300 a day -------------------------------------------------------------------------------------
select pg_temp.setup();
select pg_temp.warn('a1', 'group_alert', '11 hours'), pg_temp.warn('b2', 'group_alert');
delete from public.email_tries;
insert into public.email_tries (claimed_at) select pg_temp.at('-11 hours') from generate_series(1, 299);
select is(pg_temp.claim('12 hours'), 'ana: group_alert Poster', 'number 300 goes to who waited longest');
select is(pg_temp.claim('12 hours 10 minutes'), '-', 'the next one waits');
select is(pg_temp.state(), 'group_alert claimed 1, group_alert waiting 0', '...without losing a try');
select is(pg_temp.claim('13 hours'), 'ben: group_alert Poster', '...until 24 hours have passed');

-- Asking the site to send ---------------------------------------------------------------------------
-- Runs the job and says what it put in pg_net's queue.
create function pg_temp.ask(p_at interval default '12 hours') returns text language plpgsql as $$
declare
  v_last bigint := (select coalesce(max(id), 0) from net.http_request_queue);
begin
  perform public.request_warning_emails(pg_temp.at(p_at));
  return coalesce((select string_agg(concat_ws(' ', method, url, headers ->> 'Authorization', timeout_milliseconds), ', ')
    from net.http_request_queue where id > v_last), '-');
end;
$$;
select pg_temp.setup();
select pg_temp.warn('b2', 'nudge');
select is(pg_temp.ask(), '-', 'no address and secret: nothing is called');
select vault.create_secret('https://duety.test/', 'warning_email_site');
select is(pg_temp.ask(), '-', '...nor with the address alone');
select vault.create_secret('test-secret', 'warning_email_secret');
delete from vault.secrets where name = 'warning_email_site';
select is(pg_temp.ask(), '-', '...nor with the secret alone');
select is(pg_temp.state(), 'nudge waiting 0', '...and nothing is claimed');
select vault.create_secret('https://duety.test/', 'warning_email_site');
select is(pg_temp.ask('22 hours'), '-', 'nothing is called at night');
select is(pg_temp.ask(), 'POST https://duety.test/api/send-emails Bearer test-secret 60000', 'with both, the site is called');
select pg_temp.claim();
select is(pg_temp.ask(), '-', 'nothing waiting: nothing is called');
select pg_temp.after('at_risk', $$ update public.tasks set agreed_hours = 1 TASK $$);
select is(pg_temp.ask(), '-', '...or only one that is not at risk now');

-- Who can do what --------------------------------------------------------------------------------------
select is((select schedule || ' ' || command from cron.job where jobname = 'send-warning-emails'),
  '5-59/10 * * * * select public.request_warning_emails()', 'it runs five minutes after the warnings');
set local role service_role;
select lives_ok($$ select * from public.claim_warning_emails(0) $$, 'the site can claim');
select lives_ok($$ select public.finish_warning_email(gen_random_uuid(), 'sent') $$, '...and report');
select throws_ok($$ select public.request_warning_emails() $$, '42501', null, '...but not ask itself to send');
select throws_ok($$ select * from public.email_tries $$, '42501', null, '...or change the daily count');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('b2'), 'role', 'authenticated')::text, true);
select throws_ok($$ select * from public.claim_warning_emails(1) $$, '42501', null, 'members cannot claim');
select throws_ok($$ select public.finish_warning_email(gen_random_uuid(), 'sent') $$, '42501', null, '...or report');
select throws_ok($$ select public.is_early_notice('at_risk', gen_random_uuid(), now()) $$, '42501', null, '...or ask about a task');
select throws_ok($$ select public.request_warning_emails() $$, '42501', null, '...or ask for sending');
select throws_ok($$ select email_id from public.notices $$, '42501', null, '...or see that an email went out');
select throws_ok($$ select * from public.email_tries $$, '42501', null, '...or count them');
select throws_ok($$ select * from vault.decrypted_secrets $$, '42501', null, '...or read the secret');
set local role anon;
select throws_ok($$ select * from public.claim_warning_emails(1) $$, '42501', null, 'anon cannot claim');
select throws_ok($$ select public.finish_warning_email(gen_random_uuid(), 'sent') $$, '42501', null, '...or report');

select * from finish();
rollback;
