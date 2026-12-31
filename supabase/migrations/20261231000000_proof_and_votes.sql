-- Stage 1b step 1: submit work, vote on it, approve it after 24 hours.
-- Votes are secret: nothing a member can read may show who voted, that someone
-- voted, or a count. Only the result is logged, without a name, except when the
-- leader decides under the "leader" rule.
-- Everything that writes here locks the project row first, then the task.
-- Times come from clock_timestamp() after the lock: now() is when the call
-- started, which may be long before it got its turn.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.tasks
  -- The current version. Its proof rows have exactly this created_at.
  add column submitted_at timestamptz,
  -- The project's approval rule when the work was submitted.
  add column review_mode text check (review_mode in ('leader', 'majority', 'count')),
  add column review_count integer,
  add column auto_approved boolean not null default false;

-- Rows saved in one call share a time; seq keeps their order.
alter table public.activity_log add column seq bigint generated always as identity;

-- Selecting a whole table also gives its hidden system columns. xmax changes
-- when a vote locks a row, the voter's profile included, so it would show who
-- voted. Column grants leave it out. New columns here need their own grant.
revoke select on public.profiles, public.projects, public.tasks from authenticated;
grant select (id, name, email, age_confirmed_at, created_at) on public.profiles to authenticated;
grant select (id, name, final_deadline, prof_email, approval_mode, approval_count,
  invite_token, plan_confirmed_at, created_by, created_at) on public.projects to authenticated;
grant select (id, project_id, title, first_owner, current_owner, size, difficulty,
  estimated_hours, agreed_hours, deadline, status, created_at,
  submitted_at, review_mode, review_count, auto_approved) on public.tasks to authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers: only the functions below call them
-- ---------------------------------------------------------------------------

-- Like lock_task, but for any member and any status.
create function public.lock_work(p_task_id uuid)
returns public.tasks
language plpgsql security definer set search_path = ''
as $$
declare
  v_project_id uuid;
  v_task public.tasks;
begin
  select t.project_id into v_project_id from public.tasks t where t.id = p_task_id;
  perform 1 from public.projects p where p.id = v_project_id for no key update;
  if not public.is_member(v_project_id) then
    raise exception 'not_a_member';
  end if;
  select t.* into v_task from public.tasks t where t.id = p_task_id for update;
  return v_task;
end;
$$;

-- Active members except the owner. Under "leader" only the leader, or anyone
-- else when the work is the leader's own.
create function public.work_voters(p_task public.tasks)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.user_id from public.members m
  where m.project_id = p_task.project_id
    and m.accepted_at is not null and m.left_at is null
    and m.user_id is distinct from p_task.current_owner
    and (p_task.review_mode <> 'leader' or m.role = 'leader' or exists (
      select 1 from public.members o
      where o.project_id = p_task.project_id and o.user_id = p_task.current_owner
        and o.role = 'leader'
    ));
$$;

-- Never true when nobody can vote: at least one approval is always needed.
create function public.has_enough_approvals(p_task public.tasks)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select count(v.id) >= case p_task.review_mode
      when 'leader' then 1
      when 'majority' then count(*) / 2 + 1
      when 'count' then greatest(1, least(p_task.review_count, count(*)))
    end
  from public.work_voters(p_task) w (user_id)
  left join public.votes v
    on v.task_id = p_task.id and v.voter_id = w.user_id and v.choice = 'approve';
$$;

create function public.decide_work(p_task public.tasks, p_action text, p_actor uuid, p_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.tasks
  set status = case when p_action = 'work_changes_requested'
      then 'changes_requested' else 'approved' end,
    auto_approved = p_action = 'work_auto_approved'
  where id = p_task.id;

  insert into public.activity_log (project_id, actor_id, action, task_id, occurred_at)
  values (p_task.project_id, p_actor, p_action, p_task.id, p_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Submit, vote, settle
-- ---------------------------------------------------------------------------

-- p_items: 1 to 10 of {"kind": "link", "url": ...} or
-- {"kind": "file", "storage_path": "<project_id>/<task_id>/<file>"}.
create function public.submit_work(p_task_id uuid, p_items jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_work(p_task_id);
  v_now timestamptz := clock_timestamp();
begin
  if v_task.current_owner is distinct from v_user_id then
    raise exception 'not_task_owner';
  end if;
  if v_task.status not in ('assigned', 'changes_requested', 'submitted') then
    raise exception 'task_locked';
  end if;
  if v_task.status = 'submitted' and v_now >= v_task.submitted_at + interval '24 hours' then
    raise exception 'review_ended';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items_invalid';
  end if;
  if jsonb_array_length(p_items) not between 1 and 10 then
    raise exception 'items_count_invalid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where coalesce(i ->> 'kind', '') not in ('link', 'file')
  ) then
    raise exception 'items_invalid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where i ->> 'kind' = 'link' and (
      coalesce(btrim(i ->> 'url', E' \t\r\n'), '') !~* '^https?://[^\s/?#]\S*$'
      or length(i ->> 'url') > 2000
    )
  ) then
    raise exception 'link_invalid';
  end if;
  -- One error for a missing file, someone else's file and another task's file.
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where i ->> 'kind' = 'file' and not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'proof' and o.name = i ->> 'storage_path'
        and starts_with(o.name, v_task.project_id || '/' || v_task.id || '/')
        and o.owner_id = v_user_id::text
    )
  ) then
    raise exception 'file_invalid';
  end if;

  delete from public.votes v where v.task_id = p_task_id;

  insert into public.proof (task_id, kind, url, storage_path, added_by, created_at)
  select p_task_id, i ->> 'kind',
    case when i ->> 'kind' = 'link' then btrim(i ->> 'url', E' \t\r\n') end,
    case when i ->> 'kind' = 'file' then i ->> 'storage_path' end,
    v_user_id, v_now
  from jsonb_array_elements(p_items) i;

  update public.tasks t
  set status = 'submitted', submitted_at = v_now, auto_approved = false,
    review_mode = p.approval_mode, review_count = p.approval_count
  from public.projects p
  where t.id = p_task_id and p.id = t.project_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details, occurred_at)
  values (v_task.project_id, v_user_id, 'work_submitted', p_task_id, jsonb_build_object(
    'deadline', v_task.deadline, 'resubmission', v_task.submitted_at is not null
  ), v_now);
end;
$$;

-- p_submitted_at is the version on the voter's screen.
create function public.cast_vote(
  p_task_id uuid,
  p_submitted_at timestamptz,
  p_choice text,
  p_reason text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_work(p_task_id);
  v_now timestamptz := clock_timestamp();
  v_reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  v_actor uuid;
begin
  if (p_submitted_at = v_task.submitted_at) is not true then
    raise exception 'work_outdated';
  end if;
  if v_task.status <> 'submitted' then
    raise exception 'work_decided';
  end if;
  -- check_waiting_work approves it. Doing that here and then raising would undo it.
  if v_now >= v_task.submitted_at + interval '24 hours' then
    raise exception 'review_ended';
  end if;
  if v_user_id not in (select public.work_voters(v_task)) then
    raise exception 'cannot_vote';
  end if;
  if p_choice is null or p_choice not in ('approve', 'changes') then
    raise exception 'choice_invalid';
  end if;
  if p_choice = 'approve' then
    v_reason := null;
  elsif v_reason is null or length(v_reason) > 1000 then
    raise exception 'reason_invalid';
  end if;

  insert into public.votes (task_id, voter_id, choice, reason)
  values (p_task_id, v_user_id, p_choice, v_reason)
  on conflict (task_id, voter_id) do update
  set choice = excluded.choice, reason = excluded.reason;

  -- On the leader's own work the leader can't vote, so no name is saved.
  if v_task.review_mode = 'leader' and public.is_leader(v_task.project_id) then
    v_actor := v_user_id;
  end if;
  if p_choice = 'changes' then
    perform public.decide_work(v_task, 'work_changes_requested', v_actor, v_now);
  elsif public.has_enough_approvals(v_task) then
    perform public.decide_work(v_task, 'work_approved', v_actor, v_now);
  end if;
end;
$$;

-- Settles waiting work in one project, or in all of the caller's. Pages call it
-- before they load, so it locks nothing when there is nothing to settle.
create function public.check_waiting_work(p_project_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_project_id uuid;
  v_task public.tasks;
begin
  -- In id order, so two calls never wait for each other.
  for v_project_id in
    select distinct t.project_id from public.tasks t
    where (p_project_id is null or t.project_id = p_project_id)
      and t.status = 'submitted' and public.is_active_member(t.project_id, v_user_id)
      and (clock_timestamp() >= t.submitted_at + interval '24 hours'
        or public.has_enough_approvals(t))
    order by t.project_id
  loop
    perform 1 from public.projects p where p.id = v_project_id for no key update;
    -- Read after the lock, so work another call just settled is skipped.
    for v_task in
      select t.* from public.tasks t
      where t.project_id = v_project_id and t.status = 'submitted'
      order by t.submitted_at, t.id for update
    loop
      if clock_timestamp() >= v_task.submitted_at + interval '24 hours' then
        perform public.decide_work(v_task, 'work_auto_approved', null,
          v_task.submitted_at + interval '24 hours');
      elsif public.has_enough_approvals(v_task) then
        -- Someone who had not approved left, so the approvals are now enough.
        perform public.decide_work(v_task, 'work_approved', null, clock_timestamp());
      end if;
    end loop;
  end loop;
end;
$$;

-- What the caller may know about votes: their own, and why changes were asked
-- on work they own, never who asked.
create function public.my_reviews(p_project_id uuid default null)
returns table (
  task_id uuid,
  submitted_at timestamptz,
  can_vote boolean,
  my_choice text,
  changes_reason text
)
language sql stable security definer set search_path = ''
as $$
  select r.* from (
    select t.id, t.submitted_at,
      t.status = 'submitted' and clock_timestamp() < t.submitted_at + interval '24 hours'
        and (select auth.uid()) in (select public.work_voters(t)) as can_vote,
      (select v.choice from public.votes v
        where v.task_id = t.id and v.voter_id = (select auth.uid())) as my_choice,
      case when t.status = 'changes_requested' and t.current_owner = (select auth.uid()) then
        (select v.reason from public.votes v where v.task_id = t.id and v.choice = 'changes')
      end as changes_reason
    from public.tasks t
    where (p_project_id is null or t.project_id = p_project_id)
      and t.status in ('submitted', 'approved', 'changes_requested')
      and public.is_member(t.project_id)
  ) r
  where r.can_vote or r.my_choice is not null or r.changes_reason is not null;
$$;

-- ---------------------------------------------------------------------------
-- Replaced: same signatures as before
-- ---------------------------------------------------------------------------

-- New: a change of status alone does nothing, except removing and restoring.
-- It used to rewrite the row of whoever caused it, and members can read that.
create or replace function public.save_editor_baseline()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if tg_op = 'UPDATE'
    and (new.current_owner, new.agreed_hours, new.deadline, new.status = 'removed')
      is not distinct from (old.current_owner, old.agreed_hours, old.deadline, old.status = 'removed')
  then
    return null;
  end if;
  if not exists (
    select 1 from public.plan_baselines b
    where b.project_id = new.project_id and b.user_id = v_user_id
  ) then
    return null;
  end if;

  if tg_op = 'INSERT' or (old.status = 'removed' and new.status <> 'removed') then
    -- A restored task keeps the values the editor last said yes to.
    insert into public.plan_baselines (project_id, user_id, task_id, owner, hours, deadline)
    values (new.project_id, v_user_id, new.id, new.current_owner, new.agreed_hours, new.deadline)
    on conflict (project_id, user_id, task_id) do update set removed = false;
  elsif new.status = 'removed' then
    -- Removing also clears the task's owner; that is not a change of owner.
    update public.plan_baselines b set removed = true
    where b.project_id = new.project_id and b.user_id = v_user_id and b.task_id = new.id;
  else
    update public.plan_baselines b
    set owner = case when new.current_owner is distinct from old.current_owner
        then new.current_owner else b.owner end,
      hours = case when new.agreed_hours <> old.agreed_hours then new.agreed_hours else b.hours end,
      deadline = case when new.deadline <> old.deadline then new.deadline else b.deadline end
    where b.project_id = new.project_id and b.user_id = v_user_id and b.task_id = new.id
      and not b.removed;
  end if;
  return null;
end;
$$;

-- New: votes on waiting work are deleted, so someone who rejoins votes again.
create or replace function public.leave_project(p_project_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
begin
  perform 1 from public.projects p where p.id = p_project_id for no key update;
  if public.is_leader(p_project_id) then
    raise exception 'leader_cannot_leave';
  end if;

  update public.members
  set left_at = now()
  where project_id = p_project_id and user_id = v_user_id
    and role = 'member' and accepted_at is not null and left_at is null;
  if not found then
    raise exception 'not_a_member';
  end if;

  insert into public.activity_log (project_id, actor_id, action)
  values (p_project_id, v_user_id, 'member_left');

  -- Before the tasks are released, so someone who rejoins starts as never agreed.
  delete from public.plan_confirmations
  where project_id = p_project_id and user_id = v_user_id;
  delete from public.plan_refusals
  where project_id = p_project_id and user_id = v_user_id;
  delete from public.plan_baselines
  where project_id = p_project_id and user_id = v_user_id;
  -- Votes on decided work stay: the owner still needs the reason.
  delete from public.votes v using public.tasks t
  where t.id = v.task_id and t.project_id = p_project_id and t.status = 'submitted'
    and v.voter_id = v_user_id;

  -- Submitted work stays with its owner: it is waiting for approval.
  with released as (
    update public.tasks set current_owner = null, status = 'open'
    where project_id = p_project_id and current_owner = v_user_id
      and status in ('assigned', 'changes_requested')
    returning id
  )
  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  select p_project_id, v_user_id, 'task_released', r.id, jsonb_build_object('from', v_user_id)
  from released r;

  if found then
    perform public.reopen_plan(p_project_id, v_user_id);
  else
    -- Fewer members now, so the confirmations left may be a majority.
    perform public.confirm_plan_if_majority(p_project_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Proof: rows only through submit_work, files only from the task's owner
-- ---------------------------------------------------------------------------

drop policy "proof: current owner adds" on public.proof;
revoke insert (task_id, kind, storage_path, url) on public.proof from authenticated;

create function public.can_upload_proof_object(p_name text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  -- Also checks the path, so the cast below is safe.
  if not public.can_use_proof_object(p_name) then
    return false;
  end if;
  return exists (
    select 1 from public.tasks t
    where t.id = split_part(p_name, '/', 2)::uuid
      and t.current_owner = (select auth.uid())
      and (t.status in ('assigned', 'changes_requested') or (
        t.status = 'submitted' and clock_timestamp() < t.submitted_at + interval '24 hours'
      ))
  );
end;
$$;

drop policy "proof bucket: members upload" on storage.objects;
create policy "proof bucket: task owner uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proof' and public.can_upload_proof_object(name));

-- Files upload as soon as they are chosen, so until one is submitted only its uploader can open it.
drop policy "proof bucket: members read" on storage.objects;
create policy "proof bucket: members read submitted" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'proof' and public.can_use_proof_object(name) and (
      owner_id = (select auth.uid())::text
      or exists (select 1 from public.proof p where p.storage_path = objects.name)
    )
  );

-- M4A and WAV each have two names, depending on the browser.
update storage.buckets set allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/heic',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav'
] where id = 'proof';

-- ---------------------------------------------------------------------------
-- Grants (replaced functions keep theirs)
-- ---------------------------------------------------------------------------

revoke execute on function
  public.lock_work(uuid), public.work_voters(public.tasks),
  public.has_enough_approvals(public.tasks),
  public.decide_work(public.tasks, text, uuid, timestamptz)
from public, anon, authenticated;

revoke execute on function
  public.submit_work(uuid, jsonb), public.cast_vote(uuid, timestamptz, text, text),
  public.check_waiting_work(uuid), public.my_reviews(uuid),
  public.can_upload_proof_object(text)
from public, anon;
grant execute on function
  public.submit_work(uuid, jsonb), public.cast_vote(uuid, timestamptz, text, text),
  public.check_waiting_work(uuid), public.my_reviews(uuid),
  public.can_upload_proof_object(text)
to authenticated;
