-- Stage 1a step 5: tasks, plan confirmation and project settings.
-- Errors the app maps are raised with code P0001 and a fixed message.
-- Every function that writes the plan locks the project row first, so two
-- calls on one project run one after the other. The lock is "no key update"
-- because inserting a row that references the project must not wait for it:
-- accept_invite and set_job_title hold a members row while they do that.

-- Log rows point at tasks and can't be deleted, so a task is never deleted.
alter table public.tasks drop constraint tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('open', 'assigned', 'submitted', 'approved', 'changes_requested', 'removed'));

-- ---------------------------------------------------------------------------
-- Internal helpers: only the functions below call them
-- ---------------------------------------------------------------------------

create function public.is_active_member(p_project_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.project_id = p_project_id and m.user_id = p_user_id
      and m.accepted_at is not null and m.left_at is null
  );
$$;

-- Locks the task's project, checks the caller's role, then reads the task.
-- An unknown task gives the same error as someone else's project.
create function public.lock_task(p_task_id uuid, p_leader_only boolean)
returns public.tasks
language plpgsql security definer set search_path = ''
as $$
declare
  v_project_id uuid;
  v_task public.tasks;
begin
  select t.project_id into v_project_id from public.tasks t where t.id = p_task_id;
  perform 1 from public.projects p where p.id = v_project_id for no key update;
  if p_leader_only and not public.is_leader(v_project_id) then
    raise exception 'not_leader';
  end if;
  if not public.is_member(v_project_id) then
    raise exception 'not_a_member';
  end if;

  -- Read after the lock, so this sees what the previous call saved.
  select t.* into v_task from public.tasks t where t.id = p_task_id for update;
  if v_task.status in ('submitted', 'approved', 'removed') then
    raise exception 'task_locked';
  end if;
  return v_task;
end;
$$;

create function public.check_task_deadline(p_project_id uuid, p_deadline timestamptz)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_deadline is null or p_deadline <= now() then
    raise exception 'deadline_invalid';
  end if;
  if p_deadline > (select p.final_deadline from public.projects p where p.id = p_project_id) then
    raise exception 'deadline_after_final';
  end if;
end;
$$;

-- Last safe start = deadline minus the high end of the range around the hours.
-- Same rule as lastSafeStart in lib/estimate.ts.
create function public.check_task_hours(p_hours numeric, p_deadline timestamptz)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if p_hours is null or p_hours <= 0 then
    raise exception 'hours_invalid';
  end if;
  if p_hours > 8 then
    raise exception 'hours_over_limit';
  end if;
  if p_deadline - p_hours * 1.25 * interval '1 hour' < now() then
    raise exception 'last_safe_start_passed';
  end if;
end;
$$;

-- {"field": {"from": ..., "to": ...}}, or {} if the value is the same.
create function public.logged_change(p_field text, p_from anyelement, p_to anyelement)
returns jsonb
language sql stable set search_path = ''
as $$
  select case when p_from is distinct from p_to
    then jsonb_build_object(p_field, jsonb_build_object('from', p_from, 'to', p_to))
    else '{}'::jsonb end;
$$;

-- The plan changed, so everyone has to confirm it again.
create function public.reopen_plan(p_project_id uuid, p_user_id uuid, p_task_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.plan_confirmations c where c.project_id = p_project_id;
  update public.projects set plan_confirmed_at = null
  where id = p_project_id and plan_confirmed_at is not null;
  if found then
    insert into public.activity_log (project_id, actor_id, action, task_id)
    values (p_project_id, p_user_id, 'plan_reopened', p_task_id);
  end if;
end;
$$;

-- Confirms the plan once more than half of the active members agree.
create function public.confirm_plan_if_majority(p_project_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.projects p set plan_confirmed_at = now()
  where p.id = p_project_id and p.plan_confirmed_at is null
    and (
      select count(c.id) * 2 > count(*)
      from public.members m
      left join public.plan_confirmations c
        on c.project_id = m.project_id and c.user_id = m.user_id
      where m.project_id = p_project_id
        and m.accepted_at is not null and m.left_at is null
    );
  if found then
    insert into public.activity_log (project_id, action)
    values (p_project_id, 'plan_confirmed');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------

-- The estimate is worked out in lib/estimate.ts and passed in.
create function public.create_task(
  p_project_id uuid,
  p_title text,
  p_size text,
  p_difficulty text,
  p_estimated_hours numeric,
  p_deadline timestamptz,
  p_owner uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_title text := coalesce(btrim(p_title, E' \t\r\n'), '');
  v_task_id uuid;
begin
  perform 1 from public.projects p where p.id = p_project_id for no key update;
  if not public.is_leader(p_project_id) then
    raise exception 'not_leader';
  end if;
  if v_title = '' or length(v_title) > 120 then
    raise exception 'title_invalid';
  end if;
  if p_size is null or p_size not in ('S', 'M', 'L') then
    raise exception 'size_invalid';
  end if;
  if p_difficulty is null or p_difficulty not in ('easy', 'medium', 'hard') then
    raise exception 'difficulty_invalid';
  end if;
  perform public.check_task_deadline(p_project_id, p_deadline);
  perform public.check_task_hours(p_estimated_hours, p_deadline);
  if p_owner is not null and not public.is_active_member(p_project_id, p_owner) then
    raise exception 'owner_not_member';
  end if;

  insert into public.tasks
    (project_id, title, first_owner, current_owner, size, difficulty,
     estimated_hours, agreed_hours, deadline, status)
  values
    (p_project_id, v_title, p_owner, p_owner, p_size, p_difficulty,
     p_estimated_hours, p_estimated_hours, p_deadline,
     case when p_owner is null then 'open' else 'assigned' end)
  returning id into v_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (p_project_id, v_user_id, 'task_created', v_task_id, jsonb_build_object(
    'title', v_title,
    'size', p_size,
    'difficulty', p_difficulty,
    'estimated_hours', p_estimated_hours,
    'deadline', p_deadline,
    'owner', p_owner
  ));
  perform public.reopen_plan(p_project_id, v_user_id, v_task_id);

  return v_task_id;
end;
$$;

-- The estimate only counts when the size or difficulty changes. The agreed
-- hours then start again from it.
create function public.update_task(
  p_task_id uuid,
  p_title text,
  p_size text,
  p_difficulty text,
  p_estimated_hours numeric,
  p_deadline timestamptz
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_title text := coalesce(btrim(p_title, E' \t\r\n'), '');
  v_task public.tasks := public.lock_task(p_task_id, true);
  v_estimated numeric := v_task.estimated_hours;
  v_agreed numeric := v_task.agreed_hours;
  v_changes jsonb;
begin
  if v_title = '' or length(v_title) > 120 then
    raise exception 'title_invalid';
  end if;
  if p_size is null or p_size not in ('S', 'M', 'L') then
    raise exception 'size_invalid';
  end if;
  if p_difficulty is null or p_difficulty not in ('easy', 'medium', 'hard') then
    raise exception 'difficulty_invalid';
  end if;
  if (p_size, p_difficulty) is distinct from (v_task.size, v_task.difficulty) then
    v_estimated := p_estimated_hours;
    v_agreed := p_estimated_hours;
  end if;
  -- An unchanged deadline may have passed; that must not block a title edit.
  if p_deadline is distinct from v_task.deadline then
    perform public.check_task_deadline(v_task.project_id, p_deadline);
  end if;
  if (v_agreed, p_deadline) is distinct from (v_task.agreed_hours, v_task.deadline) then
    perform public.check_task_hours(v_agreed, p_deadline);
  end if;

  v_changes := public.logged_change('title', v_task.title, v_title)
    || public.logged_change('size', v_task.size, p_size)
    || public.logged_change('difficulty', v_task.difficulty, p_difficulty)
    || public.logged_change('estimated_hours', v_task.estimated_hours, v_estimated)
    || public.logged_change('agreed_hours', v_task.agreed_hours, v_agreed)
    || public.logged_change('deadline', v_task.deadline, p_deadline);
  if v_changes = '{}' then
    return;
  end if;

  update public.tasks
  set title = v_title, size = p_size, difficulty = p_difficulty,
    estimated_hours = v_estimated, agreed_hours = v_agreed, deadline = p_deadline
  where id = p_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (v_task.project_id, v_user_id, 'task_updated', p_task_id, v_changes);
  if v_changes ?| array['agreed_hours', 'deadline'] then
    perform public.reopen_plan(v_task.project_id, v_user_id, p_task_id);
  end if;
end;
$$;

create function public.set_task_hours(p_task_id uuid, p_hours numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_task(p_task_id, false);
begin
  if p_hours is not distinct from v_task.agreed_hours then
    return;
  end if;
  perform public.check_task_hours(p_hours, v_task.deadline);

  update public.tasks set agreed_hours = p_hours where id = p_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (v_task.project_id, v_user_id, 'task_hours_changed', p_task_id,
    jsonb_build_object('from', v_task.agreed_hours, 'to', p_hours));
  perform public.reopen_plan(v_task.project_id, v_user_id, p_task_id);
end;
$$;

-- p_owner null clears the owner, so members can pick the task.
create function public.assign_task(p_task_id uuid, p_owner uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_task(p_task_id, true);
begin
  if p_owner is not distinct from v_task.current_owner then
    return;
  end if;
  if p_owner is not null and not public.is_active_member(v_task.project_id, p_owner) then
    raise exception 'owner_not_member';
  end if;

  update public.tasks
  set current_owner = p_owner, first_owner = coalesce(first_owner, p_owner),
    status = case when p_owner is null then 'open' else 'assigned' end
  where id = p_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (v_task.project_id, v_user_id, 'task_assigned', p_task_id,
    jsonb_build_object('from', v_task.current_owner, 'to', p_owner));
  perform public.reopen_plan(v_task.project_id, v_user_id, p_task_id);
end;
$$;

create function public.pick_task(p_task_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_task(p_task_id, false);
begin
  -- A double click by the person who already got it.
  if v_task.current_owner = v_user_id then
    return;
  end if;
  if v_task.current_owner is not null then
    raise exception 'task_not_open';
  end if;

  update public.tasks
  set current_owner = v_user_id, first_owner = coalesce(first_owner, v_user_id),
    status = 'assigned'
  where id = p_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id)
  values (v_task.project_id, v_user_id, 'task_picked', p_task_id);
  perform public.reopen_plan(v_task.project_id, v_user_id, p_task_id);
end;
$$;

-- The owner is cleared too, since a current owner may add proof.
create function public.remove_task(p_task_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_task public.tasks := public.lock_task(p_task_id, true);
begin
  update public.tasks set status = 'removed', current_owner = null where id = p_task_id;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (v_task.project_id, v_user_id, 'task_removed', p_task_id,
    jsonb_build_object('title', v_task.title, 'owner', v_task.current_owner));
  perform public.reopen_plan(v_task.project_id, v_user_id, p_task_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Plan confirmation and leaving
-- ---------------------------------------------------------------------------

create function public.confirm_plan(p_project_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
begin
  perform 1 from public.projects p where p.id = p_project_id for no key update;
  if not public.is_member(p_project_id) then
    raise exception 'not_a_member';
  end if;
  if not exists (
    select 1 from public.tasks t where t.project_id = p_project_id and t.status <> 'removed'
  ) then
    raise exception 'no_tasks';
  end if;

  insert into public.plan_confirmations (project_id, user_id)
  values (p_project_id, v_user_id)
  on conflict do nothing;
  if not found then
    return;
  end if;

  insert into public.activity_log (project_id, actor_id, action)
  values (p_project_id, v_user_id, 'member_confirmed_plan');
  perform public.confirm_plan_if_majority(p_project_id);
end;
$$;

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

  delete from public.plan_confirmations
  where project_id = p_project_id and user_id = v_user_id;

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
-- Project settings
-- ---------------------------------------------------------------------------

create function public.update_project_settings(
  p_project_id uuid,
  p_final_deadline timestamptz,
  p_prof_email text,
  p_approval_mode text,
  p_approval_count integer default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_prof_email text := coalesce(btrim(p_prof_email, E' \t\r\n'), '');
  v_project public.projects;
  v_changes jsonb;
begin
  select p.* into v_project from public.projects p where p.id = p_project_id for no key update;
  if not public.is_leader(p_project_id) then
    raise exception 'not_leader';
  end if;
  -- An unchanged deadline may have passed; that must not block the rest.
  if p_final_deadline is distinct from v_project.final_deadline then
    if p_final_deadline is null or p_final_deadline <= now() or p_final_deadline = 'infinity' then
      raise exception 'deadline_invalid';
    end if;
    -- Approved tasks are finished and can't be moved, so they don't count.
    if exists (
      select 1 from public.tasks t
      where t.project_id = p_project_id and t.status not in ('approved', 'removed')
        and t.deadline > p_final_deadline
    ) then
      raise exception 'deadline_before_tasks';
    end if;
  end if;
  if length(v_prof_email) > 254 or v_prof_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'prof_email_invalid';
  end if;
  if p_approval_mode is null
    or p_approval_mode not in ('leader', 'majority', 'count')
    or (p_approval_mode = 'count' and coalesce(p_approval_count, 0) < 1)
    or (p_approval_mode <> 'count' and p_approval_count is not null)
  then
    raise exception 'approval_invalid';
  end if;

  v_changes := public.logged_change('final_deadline', v_project.final_deadline, p_final_deadline)
    || public.logged_change('prof_email', v_project.prof_email, v_prof_email)
    || public.logged_change('approval_mode', v_project.approval_mode, p_approval_mode)
    || public.logged_change('approval_count', v_project.approval_count, p_approval_count);
  if v_changes = '{}' then
    return;
  end if;

  update public.projects
  set final_deadline = p_final_deadline, prof_email = v_prof_email,
    approval_mode = p_approval_mode, approval_count = p_approval_count
  where id = p_project_id;

  insert into public.activity_log (project_id, actor_id, action, details)
  values (p_project_id, v_user_id, 'project_settings_changed', v_changes);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function
  public.is_active_member(uuid, uuid), public.lock_task(uuid, boolean),
  public.check_task_deadline(uuid, timestamptz), public.check_task_hours(numeric, timestamptz),
  public.logged_change(text, anyelement, anyelement),
  public.reopen_plan(uuid, uuid, uuid), public.confirm_plan_if_majority(uuid)
from public, anon, authenticated;

revoke execute on function
  public.create_task(uuid, text, text, text, numeric, timestamptz, uuid),
  public.update_task(uuid, text, text, text, numeric, timestamptz),
  public.set_task_hours(uuid, numeric), public.assign_task(uuid, uuid),
  public.pick_task(uuid), public.remove_task(uuid),
  public.confirm_plan(uuid), public.leave_project(uuid),
  public.update_project_settings(uuid, timestamptz, text, text, integer)
from public, anon;
grant execute on function
  public.create_task(uuid, text, text, text, numeric, timestamptz, uuid),
  public.update_task(uuid, text, text, text, numeric, timestamptz),
  public.set_task_hours(uuid, numeric), public.assign_task(uuid, uuid),
  public.pick_task(uuid), public.remove_task(uuid),
  public.confirm_plan(uuid), public.leave_project(uuid),
  public.update_project_settings(uuid, timestamptz, text, text, integer)
to authenticated;

-- These now change only through update_project_settings, so they are logged.
revoke update (final_deadline, prof_email, approval_mode, approval_count)
  on public.projects from authenticated;
