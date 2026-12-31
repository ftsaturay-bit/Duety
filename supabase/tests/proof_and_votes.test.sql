-- Submitting work, secret votes and the 24 hours. Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;

select plan(112);

-- leader a1, members b2, c3 and d4, outsider e5
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'cora@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'dan@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'eli@example.test');
update public.profiles set age_confirmed_at = now();

-- Short names, so the checks below stay readable.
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
-- A new project (t.project) with the first p_size people and a task (t.task).
create function pg_temp.setup(p_size int, p_mode text, p_count int, p_owner text) returns void language plpgsql as $$
declare
  v_project uuid := gen_random_uuid();
  v_task uuid := gen_random_uuid();
begin
  insert into public.projects (id, name, final_deadline, prof_email, approval_mode, approval_count, created_by)
  values (v_project, 'Science fair', now() + interval '30 days', 'prof@example.test', p_mode, p_count, pg_temp.uid('a1'));
  insert into public.members (project_id, user_id, role, accepted_at)
  select v_project, pg_temp.uid(w), case w when 'a1' then 'leader' else 'member' end, now()
  from unnest((array['a1', 'b2', 'c3', 'd4'])[1:p_size]) w;
  insert into public.tasks (id, project_id, title, first_owner, current_owner, size, difficulty,
    estimated_hours, agreed_hours, deadline, status)
  values (v_task, v_project, 'Poster', pg_temp.uid(p_owner), pg_temp.uid(p_owner), 'M', 'medium', 3, 3,
    now() + interval '10 days', 'assigned');
  perform set_config('t.project', v_project::text, true), set_config('t.task', v_task::text, true);
end;
$$;
create function pg_temp.status() returns text language sql as $$
  select status || case when auto_approved then ' auto' else '' end from public.tasks where id = pg_temp.id('task');
$$;
create function pg_temp.submit(p_who text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_who);
  perform public.submit_work(pg_temp.id('task'), '[{"kind":"link","url":"https://example.test/a"}]');
end;
$$;
-- Votes on the current version. Returns the new status, or the error.
create function pg_temp.vote(p_who text, p_choice text default 'approve', p_reason text default null)
returns text language plpgsql as $$
begin
  perform pg_temp.act_as(p_who);
  perform public.cast_vote(pg_temp.id('task'),
    (select submitted_at from public.tasks where id = pg_temp.id('task')), p_choice, p_reason);
  return pg_temp.status();
exception when raise_exception then
  return sqlerrm;
end;
$$;
-- Submits and lets people approve in turn, e.g. 'a1:submitted c3:approved'.
create function pg_temp.approvals(p_size int, p_mode text, p_count int, p_owner text, variadic p_voters text[] default '{}')
returns text language plpgsql as $$
declare
  v_who text;
  v_result text := '';
begin
  perform pg_temp.setup(p_size, p_mode, p_count, p_owner);
  perform pg_temp.submit(p_owner);
  foreach v_who in array p_voters loop
    v_result := v_result || ' ' || v_who || ':' || pg_temp.vote(v_who);
  end loop;
  return btrim(v_result);
end;
$$;
-- Alone in the group: check_waiting_work before and after the 24 hours.
create function pg_temp.alone(p_mode text, p_count int) returns text language plpgsql as $$
declare
  v_result text;
begin
  perform pg_temp.setup(1, p_mode, p_count, 'a1');
  perform pg_temp.submit('a1');
  v_result := pg_temp.vote('a1');
  perform public.check_waiting_work(pg_temp.id('project'));
  v_result := v_result || ', ' || pg_temp.status();
  perform pg_temp.waited('24 hours');
  perform public.check_waiting_work(pg_temp.id('project'));
  return v_result || ', ' || pg_temp.status();
end;
$$;
-- Pretends the work was submitted this long ago.
create function pg_temp.waited(p_time interval) returns void language sql security definer as $$
  update public.tasks set submitted_at = now() - p_time where id = pg_temp.id('task');
$$;
-- The log of the task: action, who (or system) and details.
create function pg_temp.log() returns text language sql as $$
  select string_agg(action || ' ' || coalesce(right(actor_id::text, 2), 'system'), ', ' order by seq)
  from public.activity_log where task_id = pg_temp.id('task');
$$;
-- Everything the caller can read, with row versions where they are readable.
create function pg_temp.visible() returns text language plpgsql as $$
declare
  v_table text;
  v_rows text;
  v_all text := '';
begin
  foreach v_table in array array['activity_log', 'members', 'proof', 'plan_confirmations', 'plan_baselines', 'plan_refusals'] loop
    execute format('select string_agg(ctid::text || x::text, %L order by ctid) from public.%I x', ',', v_table) into v_rows;
    v_all := v_all || coalesce(v_rows, '-');
  end loop;
  -- Only the columns they were granted: warn_from on tasks is not.
  foreach v_table in array array['tasks', 'projects', 'profiles', 'plan_changes'] loop
    execute format('select string_agg(x::text, %L order by x::text) from (select %s from public.%I) x', ',', (
      select string_agg(quote_ident(attname), ',' order by attnum) from pg_attribute
      where attrelid = ('public.' || v_table)::regclass and attnum > 0 and not attisdropped
        and has_column_privilege(attrelid, attnum, 'select')
    ), v_table) into v_rows;
    v_all := v_all || coalesce(v_rows, '-');
  end loop;
  return md5(v_all);
end;
$$;

-- Every approval rule, by group size --------------------------------------------
select is(pg_temp.alone('majority', null), 'cannot_vote, submitted, approved auto', 'majority, 1 person: only the 24 hours approve it');
select is(pg_temp.alone('count', 1), 'cannot_vote, submitted, approved auto', 'count, 1 person: the same');
select is(pg_temp.alone('leader', null), 'cannot_vote, submitted, approved auto', 'leader, 1 person: the same');

select is(pg_temp.approvals(2, 'majority', null, 'b2', 'a1'), 'a1:approved', 'majority, 2 people: the other one decides');
select is(pg_temp.approvals(3, 'majority', null, 'b2', 'a1', 'c3'), 'a1:submitted c3:approved', 'majority, 3 people: half of 2 is not enough');
select is(pg_temp.approvals(4, 'majority', null, 'b2', 'a1', 'c3', 'd4'), 'a1:submitted c3:approved d4:work_decided', 'majority, 4 people: 2 of 3');
select is(pg_temp.approvals(4, 'majority', null, 'a1', 'b2', 'c3'), 'b2:submitted c3:approved', 'majority on the leader''s own task is the same');

select is(pg_temp.approvals(2, 'count', 3, 'b2', 'a1'), 'a1:approved', 'count 3, 2 people: drops to 1');
select is(pg_temp.approvals(3, 'count', 3, 'b2', 'a1', 'c3'), 'a1:submitted c3:approved', 'count 3, 3 people: drops to 2');
select is(pg_temp.approvals(4, 'count', 3, 'b2', 'a1', 'c3', 'd4'), 'a1:submitted c3:submitted d4:approved', 'count 3, 4 people: all 3');
select is(pg_temp.approvals(4, 'count', 1, 'b2', 'd4'), 'd4:approved', 'count 1, 4 people: the first one');

select is(pg_temp.approvals(2, 'leader', null, 'b2', 'a1'), 'a1:approved', 'leader, 2 people');
select is(pg_temp.log(), 'work_submitted b2, work_approved a1', 'the log names the leader who decides');
select is(pg_temp.approvals(3, 'leader', null, 'b2', 'c3', 'a1'), 'c3:cannot_vote a1:approved', 'leader, 3 people: others can''t vote');
select is(pg_temp.approvals(4, 'leader', null, 'b2', 'd4', 'c3', 'a1'), 'd4:cannot_vote c3:cannot_vote a1:approved', 'leader, 4 people: the same');
select is(pg_temp.approvals(2, 'leader', null, 'a1', 'b2'), 'b2:approved', 'leader''s own task, 2 people: the other one decides');
select is(pg_temp.approvals(4, 'leader', null, 'a1', 'a1', 'd4'), 'a1:cannot_vote d4:approved', 'leader''s own task, 4 people: any one of the others');
select is(pg_temp.log(), 'work_submitted a1, work_approved system', '...and the log does not say who');
select is((select details from public.activity_log where action = 'work_approved' and task_id = pg_temp.id('task')), '{}', '...nor do its details');

-- Asking for changes ----------------------------------------------------------------
select pg_temp.setup(4, 'majority', null, 'b2');
select pg_temp.submit('b2');
select is(pg_temp.vote('c3', 'changes'), 'reason_invalid', 'asking for changes needs a reason');
select is(pg_temp.vote('c3', 'changes', E' \n\t '), 'reason_invalid', 'spaces are not a reason');
select is(pg_temp.vote('c3', 'changes', repeat('x', 1001)), 'reason_invalid', 'a reason has 1000 characters at most');
select is(pg_temp.vote('c3', 'maybe'), 'choice_invalid', 'a vote is approve or changes');
select is(pg_temp.vote('c3', null), 'choice_invalid', 'a vote needs a choice');
select is(pg_temp.vote('b2'), 'cannot_vote', 'the owner cannot vote');
select is(pg_temp.vote('e5'), 'not_a_member', 'an outsider cannot vote');
select is(pg_temp.vote('c3'), 'submitted', 'one approval of three waits');
select is(pg_temp.vote('c3'), 'submitted', 'voting twice counts once');
select is(pg_temp.vote('c3', 'changes', E' Fix the title \n'), 'changes_requested', 'an approval can become changes, which decides at once');
select is(pg_temp.log(), 'work_submitted b2, work_changes_requested system', 'the log does not say who asked');
select is(pg_temp.vote('d4'), 'work_decided', 'nothing changes after a decision');
select is((select row(can_vote, my_choice, changes_reason)::text from public.my_reviews(pg_temp.id('project'))),
  '(f,changes,)', 'who asked sees their own vote');
select pg_temp.act_as('d4');
select is((select count(*)::int from public.my_reviews(pg_temp.id('project'))), 0, 'others do not get the reason');
select pg_temp.act_as('b2');
select is((select row(can_vote, my_choice, changes_reason)::text from public.my_reviews(pg_temp.id('project'))),
  '(f,,"Fix the title")', 'the owner gets the trimmed reason');
select is(pg_temp.approvals(4, 'leader', null, 'b2'), '', 'leader rule, submitted');
select is(pg_temp.vote('a1', 'changes', 'No'), 'changes_requested', 'the leader asks for changes');
select is(pg_temp.log(), 'work_submitted b2, work_changes_requested a1', '...and is named');
select pg_temp.approvals(4, 'leader', null, 'a1');
select is(pg_temp.vote('c3', 'changes', 'No'), 'changes_requested', 'someone asks the leader for changes');
select is(pg_temp.log(), 'work_submitted a1, work_changes_requested system', '...and is not named');

-- New versions ------------------------------------------------------------------------
select pg_temp.setup(4, 'majority', null, 'b2');
select pg_temp.submit('b2');
select set_config('t.version', (select submitted_at::text from public.tasks where id = pg_temp.id('task')), true);
select pg_temp.vote('c3');
update public.projects set approval_mode = 'count', approval_count = 1 where id = pg_temp.id('project');
select is(pg_temp.vote('c3'), 'submitted', 'waiting work keeps the rule it was submitted under');
select pg_temp.submit('b2');
select throws_ok($$ select pg_temp.act_as('d4'); select public.cast_vote(pg_temp.id('task'), current_setting('t.version')::timestamptz, 'approve') $$,
  'P0001', 'work_outdated', 'a vote on an older version is refused');
select throws_ok($$ select public.cast_vote(pg_temp.id('task'), null, 'approve') $$,
  'P0001', 'work_outdated', 'a vote needs a version');
select is((select count(*)::int from public.votes where task_id = pg_temp.id('task')), 0, 'a new version clears the votes');
select is((select review_mode || review_count from public.tasks where id = pg_temp.id('task')), 'count1', '...and takes the rule as it is now');
select is((select string_agg((p.created_at = t.submitted_at)::text, ',' order by p.created_at)
  from public.proof p join public.tasks t on t.id = p.task_id where t.id = pg_temp.id('task')),
  'false,true', 'old proof stays; the latest has the time of the submission');
select is((select string_agg(details ->> 'resubmission', ',' order by seq) from public.activity_log where task_id = pg_temp.id('task')),
  'false,true', 'the log says which one is a resubmission');
select is((select bool_and((details ->> 'deadline')::timestamptz = now() + interval '10 days') from public.activity_log where task_id = pg_temp.id('task')),
  true, '...and the deadline at that moment');
select is(pg_temp.vote('d4'), 'approved', 'the new version is decided by the new rule');
select throws_ok($$ select pg_temp.submit('b2') $$, 'P0001', 'task_locked', 'approved work cannot be submitted again');
select pg_temp.setup(2, 'majority', null, 'b2');
select pg_temp.submit('b2');
select pg_temp.vote('a1', 'changes', 'No');
select pg_temp.submit('b2');
select is(pg_temp.status(), 'submitted', 'work can be submitted again after changes were asked');
update public.tasks set status = 'assigned', deadline = now() - interval '1 day' where id = pg_temp.id('task');
select pg_temp.submit('b2');
select is(pg_temp.status(), 'submitted', 'late work can be submitted');

-- The 24 hours --------------------------------------------------------------------------
select pg_temp.approvals(4, 'majority', null, 'b2', 'c3');
select pg_temp.waited('23 hours 59 minutes');
select public.check_waiting_work();
select is(pg_temp.status(), 'submitted', 'nothing happens before the 24 hours');
select pg_temp.waited('24 hours');
select is(pg_temp.vote('a1'), 'review_ended', 'at 24 hours exactly it is too late to vote');
select throws_ok($$ select pg_temp.submit('b2') $$, 'P0001', 'review_ended', '...and to send a new version');
select is(pg_temp.status(), 'submitted', 'a refusal does not approve it');
select pg_temp.act_as('d4');
select is((select count(*)::int from public.my_reviews(pg_temp.id('project'))), 0, '...and nobody is asked to vote any more');
select pg_temp.act_as('e5');
select public.check_waiting_work(pg_temp.id('project'));
select is(pg_temp.status(), 'submitted', 'an outsider''s check does nothing');
select pg_temp.act_as('b2');
select public.check_waiting_work();
select public.check_waiting_work(pg_temp.id('project'));
select is(pg_temp.status(), 'approved auto', 'the check approves it');
select is(pg_temp.log(), 'work_submitted b2, work_auto_approved system', '...logged once, by nobody');
select is((select occurred_at from public.activity_log where task_id = pg_temp.id('task') and action = 'work_auto_approved'),
  now(), '...at the moment the 24 hours ran out');

-- Leaving ----------------------------------------------------------------------------------
select pg_temp.approvals(4, 'majority', null, 'b2', 'c3');
select pg_temp.act_as('d4');
select public.leave_project(pg_temp.id('project'));
select public.check_waiting_work(pg_temp.id('project'));
select is(pg_temp.status(), 'submitted', 'someone who left settles nothing');
select pg_temp.act_as('b2');
select public.check_waiting_work(pg_temp.id('project'));
select is(pg_temp.status(), 'submitted', '1 approval of the 2 people left is not enough');
select is(pg_temp.vote('d4'), 'not_a_member', 'someone who left cannot vote');

select pg_temp.approvals(3, 'majority', null, 'b2', 'a1');
select pg_temp.act_as('c3');
select public.leave_project(pg_temp.id('project'));
select pg_temp.act_as('a1');
select public.check_waiting_work();
select public.check_waiting_work();
select is(pg_temp.status(), 'approved', 'when the voter still missing leaves, the approvals are enough');
select is(pg_temp.log(), 'work_submitted b2, work_approved system', '...logged once, not as auto');

select pg_temp.approvals(3, 'majority', null, 'b2', 'c3');
select pg_temp.act_as('c3');
select public.leave_project(pg_temp.id('project'));
select is((select count(*)::int from public.votes where task_id = pg_temp.id('task')), 0, 'leaving deletes a vote on waiting work');
update public.members set left_at = null where project_id = pg_temp.id('project');
select is((select row(can_vote, my_choice)::text from public.my_reviews(pg_temp.id('project'))), '(t,)', 'who rejoins can vote again');
select is(pg_temp.vote('a1'), 'submitted', '...and the old approval does not count');
select is(pg_temp.vote('c3', 'changes', 'Too short'), 'changes_requested', 'they ask for changes');
select public.leave_project(pg_temp.id('project'));
select pg_temp.act_as('b2');
select is((select changes_reason from public.my_reviews(pg_temp.id('project'))), 'Too short', 'the reason stays when they leave after the decision');

select pg_temp.approvals(2, 'count', 2, 'b2');
select pg_temp.act_as('b2');
select public.leave_project(pg_temp.id('project'));
select is(pg_temp.vote('a1'), 'approved', 'when the owner left, the leader alone can still decide');
select pg_temp.approvals(2, 'majority', null, 'a1');
select pg_temp.act_as('b2');
select public.leave_project(pg_temp.id('project'));
select pg_temp.act_as('a1');
select public.check_waiting_work();
select is(pg_temp.status(), 'submitted', 'when the only voter leaves, no votes is not approval');
select pg_temp.approvals(2, 'majority', null, 'b2');
select pg_temp.act_as('b2');
select public.leave_project(pg_temp.id('project'));
select is(pg_temp.vote('a1', 'changes', 'No'), 'changes_requested', 'changes can be asked after the owner left');
select is((select right(current_owner::text, 2) from public.tasks where id = pg_temp.id('task')), 'b2', '...and the task keeps its owner');
select throws_ok($$ select pg_temp.submit('b2') $$, 'P0001', 'not_a_member', '...who cannot submit');

-- Proof ----------------------------------------------------------------------------------------
select pg_temp.setup(3, 'majority', null, 'b2');
select set_config('t.folder', pg_temp.id('project') || '/' || pg_temp.id('task') || '/', true);
-- Submits these items as Ben. Returns the new status, or the error.
create function pg_temp.items(p_items jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.act_as('b2');
  perform public.submit_work(pg_temp.id('task'), p_items);
  return pg_temp.status();
exception when raise_exception then
  return sqlerrm;
end;
$$;
create function pg_temp.link(p_url text) returns text language sql as $$
  select pg_temp.items(jsonb_build_array(jsonb_build_object('kind', 'link', 'url', p_url)));
$$;
create function pg_temp.file(p_path text) returns text language sql as $$
  select pg_temp.items(jsonb_build_array(jsonb_build_object('kind', 'file', 'storage_path', p_path)));
$$;
create function pg_temp.upload(p_who text, p_path text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_who);
  insert into storage.objects (bucket_id, name, owner_id) values ('proof', p_path, pg_temp.uid(p_who));
end;
$$;
insert into storage.objects (bucket_id, name, owner_id) values
  ('proof', current_setting('t.folder') || 'cora.pdf', pg_temp.uid('c3')),
  ('proof', pg_temp.id('project') || '/' || gen_random_uuid() || '/other.pdf', pg_temp.uid('b2'));

set local role authenticated;
select is(pg_temp.link('javascript:alert(1)') || ' ' || pg_temp.link('data:text/html,x') || ' ' || pg_temp.link('ftp://example.test'),
  'link_invalid link_invalid link_invalid', 'only http and https links');
select is(pg_temp.link('https://') || ' ' || pg_temp.link(null) || ' ' || pg_temp.link(E'https://a.test\njavascript:x') || ' ' || pg_temp.link('https://a.test/' || repeat('x', 2000)),
  'link_invalid link_invalid link_invalid link_invalid', 'empty, broken and very long links are refused');
select is(pg_temp.items(null) || ' ' || pg_temp.items('{}') || ' ' || pg_temp.items('["x"]') || ' ' || pg_temp.items('[{"kind":"video"}]'),
  'items_invalid items_invalid items_invalid items_invalid', 'malformed items are refused');
select is(pg_temp.items('[]') || ' ' || pg_temp.items((select jsonb_agg('{"kind":"link","url":"https://a.test"}'::jsonb) from generate_series(1, 11))),
  'items_count_invalid items_count_invalid', '0 and 11 items are refused');
select is(pg_temp.file(current_setting('t.folder') || 'cora.pdf'), 'file_invalid', 'someone else''s file is refused');
select is(pg_temp.file(current_setting('t.folder') || 'none.pdf') || ' ' || pg_temp.file(null), 'file_invalid file_invalid', 'a missing file is refused');
select is(pg_temp.file((select name from storage.objects where name like '%/other.pdf')), 'file_invalid', 'a file outside the task''s folder is refused');
select is(pg_temp.status() || (select count(*) from public.proof where task_id = pg_temp.id('task')), 'assigned0', 'a refusal saves nothing');
select throws_ok($$ select pg_temp.submit('c3') $$, 'P0001', 'not_task_owner', 'only the owner submits');
select throws_ok($$ select pg_temp.submit('e5') $$, 'P0001', 'not_a_member', 'an outsider cannot submit');
select throws_ok($$ insert into public.proof (task_id, kind, url) values (pg_temp.id('task'), 'link', 'https://a.test') $$,
  '42501', null, 'proof cannot be added directly');

select throws_ok($$ select pg_temp.upload('c3', current_setting('t.folder') || 'a.pdf') $$, '42501', null, 'another member cannot upload to the task');
select lives_ok($$ select pg_temp.upload('b2', current_setting('t.folder') || 'a.pdf') $$, 'the owner can upload');
select is((select count(*)::int from storage.objects where name like '%/a.pdf'), 1, 'the uploader can read a file before submitting it');
select pg_temp.act_as('c3');
select is((select count(*)::int from storage.objects where name like '%/a.pdf'), 0, '...but other members cannot');
select is(pg_temp.items(jsonb_build_array(
  jsonb_build_object('kind', 'file', 'storage_path', current_setting('t.folder') || 'a.pdf'),
  '{"kind":"link","url":" HTTPS://example.test/video "}'::jsonb)), 'submitted', 'a file and a link are submitted together');
select pg_temp.act_as('c3');
select is((select string_agg(coalesce(url, 'file'), ' ' order by kind) from public.proof where task_id = pg_temp.id('task') and right(added_by::text, 2) = 'b2'),
  'file HTTPS://example.test/video', 'members read the proof');
select is((select count(*)::int from storage.objects where name like '%/a.pdf'), 1, 'members read the file');
select lives_ok($$ select pg_temp.upload('b2', current_setting('t.folder') || 'b.pdf') $$, 'the owner can upload a new version while waiting');
select pg_temp.waited('24 hours');
select throws_ok($$ select pg_temp.upload('b2', current_setting('t.folder') || 'c.pdf') $$, '42501', null, '...but not after the 24 hours');
select public.check_waiting_work();
select throws_ok($$ select pg_temp.upload('b2', current_setting('t.folder') || 'c.pdf') $$, '42501', null, '...nor when it is approved');
set local role postgres;
select is((select cardinality(allowed_mime_types) || ' ' || (allowed_mime_types && array['image/svg+xml', 'text/html', 'application/zip', 'video/mp4'])
  from storage.buckets where id = 'proof'), '17 false', 'the bucket takes only the agreed file types');

-- Votes are secret --------------------------------------------------------------------------------
select pg_temp.setup(4, 'majority', null, 'b2');
set local role authenticated;
select pg_temp.act_as('a1');
select public.confirm_plan(pg_temp.id('project'));
select pg_temp.act_as('c3');
select public.confirm_plan(pg_temp.id('project'));
select pg_temp.submit('b2');
select set_config('t.before', pg_temp.visible(), true);
select pg_temp.vote('a1');
select pg_temp.act_as('b2');
select is(pg_temp.visible(), current_setting('t.before'), 'a vote that decides nothing changes nothing members can read');
select is((select count(*)::int from public.my_reviews(pg_temp.id('project'))), 0, 'the owner is told nothing about it');
select pg_temp.act_as('d4');
select is((select row(can_vote, my_choice, changes_reason)::text from public.my_reviews(pg_temp.id('project'))), '(t,,)', 'nor is another voter');
select pg_temp.act_as('a1');
select is((select row(can_vote, my_choice, changes_reason)::text from public.my_reviews(pg_temp.id('project'))), '(t,approve,)', 'you see your own vote');
select throws_ok($$ select * from public.votes $$, '42501', null, 'votes cannot be read');
select throws_ok($$ select xmax from public.tasks $$, '42501', null, 'a vote locks the task; that cannot be seen');
select throws_ok($$ select xmax from public.projects $$, '42501', null, '...nor on the project');
select throws_ok($$ select xmax from public.profiles $$, '42501', null, '...nor on the voter''s profile');
select set_config('t.before', (select string_agg(ctid::text || b::text, ',' order by ctid) from public.plan_baselines b), true);
select is(pg_temp.vote('c3'), 'approved', 'the deciding vote');
select is((select string_agg(ctid::text || b::text, ',' order by ctid) from public.plan_baselines b), current_setting('t.before'),
  '...leaves the voter''s agreement row untouched');
select throws_ok($$ select public.has_enough_approvals(t) from public.tasks t $$, '42501', null, 'members cannot ask whether there are enough approvals');
select throws_ok($$ select public.work_voters(t) from public.tasks t $$, '42501', null, '...or who votes');
select throws_ok($$ select public.decide_work(null, 'work_approved', null, now()) $$, '42501', null, '...or decide without voting');

set local role anon;
select throws_ok($$ select public.my_reviews() $$, '42501', null, 'anon cannot call my_reviews');
select throws_ok($$ select public.check_waiting_work() $$, '42501', null, 'anon cannot call check_waiting_work');
set local role postgres;

select * from finish();
rollback;
