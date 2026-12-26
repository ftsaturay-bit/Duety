-- Step 5e-1: agree on plan changes one by one.
-- plan_baselines is what each person last said yes to. Comparing it with the
-- tasks gives the changes they still have to answer (the plan_changes view).
-- Everything that writes here holds the project lock from the previous migration.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- No rows for a person means they never agreed in that project.
create table public.plan_baselines (
  project_id uuid not null,
  user_id uuid not null,
  task_id uuid not null references public.tasks (id),
  owner uuid, -- null = open
  hours numeric not null,
  deadline timestamptz not null,
  removed boolean not null default false,
  primary key (project_id, user_id, task_id),
  foreign key (project_id, user_id) references public.members (project_id, user_id)
);

create table public.plan_refusals (
  project_id uuid not null,
  user_id uuid not null,
  task_id uuid not null references public.tasks (id),
  field text not null check (field in ('owner', 'hours', 'deadline', 'added', 'removed')),
  refused_value text, -- plan_changes.new_value; null = no owner
  primary key (project_id, user_id, task_id, field),
  foreign key (project_id, user_id) references public.members (project_id, user_id)
);

alter table public.plan_baselines enable row level security;
alter table public.plan_refusals enable row level security;
revoke all on table public.plan_baselines, public.plan_refusals from anon, authenticated;
grant select on public.plan_baselines, public.plan_refusals to authenticated;

create policy "plan_baselines: members read" on public.plan_baselines
  for select to authenticated
  using (public.is_member(project_id));

create policy "plan_refusals: members read" on public.plan_refusals
  for select to authenticated
  using (public.is_member(project_id));

-- Until now any change cleared every confirmation, so whoever has one agreed
-- to the tasks exactly as they are.
insert into public.plan_baselines (project_id, user_id, task_id, owner, hours, deadline)
select c.project_id, c.user_id, t.id, t.current_owner, t.agreed_hours, t.deadline
from public.plan_confirmations c
join public.tasks t on t.project_id = c.project_id
where t.status <> 'removed';

-- ---------------------------------------------------------------------------
-- What each active member still has to answer
-- ---------------------------------------------------------------------------

-- Values are text that never depends on the session, so the app can send
-- new_value back unchanged: an owner id (null = open), hours without trailing
-- zeros, a UTC deadline, 'removed', or all three together as JSON for a whole task.
create view public.plan_changes with (security_invoker = true) as
select
  m.project_id, m.user_id, t.id as task_id, t.title,
  c.field, c.old_value, c.new_value,
  r.task_id is not null as refused,
  not exists (
    select 1 from public.plan_baselines a
    where a.project_id = m.project_id and a.user_id = m.user_id
  ) as first_time
from public.members m
join public.tasks t on t.project_id = m.project_id
left join public.plan_baselines b
  on b.project_id = m.project_id and b.user_id = m.user_id and b.task_id = t.id
cross join lateral (
  select
    trim_scale(b.hours) as old_hours,
    trim_scale(t.agreed_hours) as new_hours,
    to_char(b.deadline at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as old_deadline,
    to_char(t.deadline at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as new_deadline
) v
cross join lateral (values
  ('owner', b.owner::text, t.current_owner::text,
    t.status <> 'removed' and not b.removed and b.owner is distinct from t.current_owner),
  ('hours', v.old_hours::text, v.new_hours::text,
    t.status <> 'removed' and not b.removed and b.hours <> t.agreed_hours),
  ('deadline', v.old_deadline, v.new_deadline,
    t.status <> 'removed' and not b.removed and b.deadline <> t.deadline),
  ('added', null,
    jsonb_build_object('owner', t.current_owner, 'hours', v.new_hours, 'deadline', v.new_deadline)::text,
    t.status <> 'removed' and coalesce(b.removed, true)),
  ('removed',
    jsonb_build_object('owner', b.owner, 'hours', v.old_hours, 'deadline', v.old_deadline)::text,
    'removed',
    t.status = 'removed' and not b.removed)
) c (field, old_value, new_value, changed)
left join public.plan_refusals r
  on r.project_id = m.project_id and r.user_id = m.user_id and r.task_id = t.id
  and r.field = c.field and r.refused_value is not distinct from c.new_value
where m.accepted_at is not null and m.left_at is null and c.changed;

revoke all on table public.plan_changes from anon, authenticated;
grant select on public.plan_changes to authenticated;

-- ---------------------------------------------------------------------------
-- Making a change is the editor's yes to that change, and to nothing else
-- ---------------------------------------------------------------------------

create function public.save_editor_baseline()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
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

create trigger tasks_save_editor_baseline
  after insert or update of current_owner, agreed_hours, deadline, status on public.tasks
  for each row execute function public.save_editor_baseline();

-- ---------------------------------------------------------------------------
-- Replaced: same signatures as before
-- ---------------------------------------------------------------------------

-- The plan changed: only people with something new to answer lose their
-- confirmation, and people with nothing left to answer get it back.
create or replace function public.reopen_plan(p_project_id uuid, p_user_id uuid, p_task_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  -- As in confirm_plan, nobody can agree to an empty plan.
  v_has_tasks boolean := exists (
    select 1 from public.tasks t where t.project_id = p_project_id and t.status <> 'removed'
  );
begin
  delete from public.plan_refusals r
  where r.project_id = p_project_id and not exists (
    select 1 from public.plan_changes c
    where c.project_id = r.project_id and c.user_id = r.user_id and c.task_id = r.task_id
      and c.field = r.field and c.new_value is not distinct from r.refused_value
  );

  delete from public.plan_confirmations pc
  where pc.project_id = p_project_id and (not v_has_tasks or exists (
    select 1 from public.plan_changes c
    where c.project_id = pc.project_id and c.user_id = pc.user_id
  ));

  if v_has_tasks then
    insert into public.plan_confirmations (project_id, user_id)
    select distinct b.project_id, b.user_id
    from public.plan_baselines b
    where b.project_id = p_project_id and not exists (
      select 1 from public.plan_changes c
      where c.project_id = b.project_id and c.user_id = b.user_id
    )
    on conflict do nothing;
  end if;

  update public.projects p set plan_confirmed_at = null
  where p.id = p_project_id and p.plan_confirmed_at is not null
    and (
      select count(c.id) * 2 <= count(*)
      from public.members m
      left join public.plan_confirmations c
        on c.project_id = m.project_id and c.user_id = m.user_id
      where m.project_id = p_project_id
        and m.accepted_at is not null and m.left_at is null
    );
  if found then
    insert into public.activity_log (project_id, actor_id, action, task_id)
    values (p_project_id, p_user_id, 'plan_reopened', p_task_id);
  else
    perform public.confirm_plan_if_majority(p_project_id);
  end if;
end;
$$;

-- Says yes to the whole plan as it is now.
create or replace function public.confirm_plan(p_project_id uuid)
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

  insert into public.plan_baselines (project_id, user_id, task_id, owner, hours, deadline)
  select t.project_id, v_user_id, t.id, t.current_owner, t.agreed_hours, t.deadline
  from public.tasks t
  where t.project_id = p_project_id and t.status <> 'removed'
  on conflict (project_id, user_id, task_id) do update
  set owner = excluded.owner, hours = excluded.hours, deadline = excluded.deadline, removed = false;
  update public.plan_baselines b set removed = true
  from public.tasks t
  where b.project_id = p_project_id and b.user_id = v_user_id
    and t.id = b.task_id and t.status = 'removed';
  delete from public.plan_refusals r
  where r.project_id = p_project_id and r.user_id = v_user_id;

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

  -- Before the tasks are released, so someone who rejoins starts as never agreed.
  delete from public.plan_confirmations
  where project_id = p_project_id and user_id = v_user_id;
  delete from public.plan_refusals
  where project_id = p_project_id and user_id = v_user_id;
  delete from public.plan_baselines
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
-- New
-- ---------------------------------------------------------------------------

-- p_answers: [{"task_id": ..., "field": ..., "new_value": ..., "agree": true}],
-- with the first three exactly as plan_changes gives them.
create function public.answer_plan_changes(p_project_id uuid, p_answers jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_answer record;
begin
  perform 1 from public.projects p where p.id = p_project_id for no key update;
  if not public.is_member(p_project_id) then
    raise exception 'not_a_member';
  end if;

  if jsonb_typeof(p_answers) is distinct from 'array' then
    raise exception 'answers_invalid';
  end if;
  -- A missing key has no type, so it counts as invalid too.
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where jsonb_typeof(a -> 'task_id') is distinct from 'string'
      or jsonb_typeof(a -> 'field') is distinct from 'string'
      or coalesce(jsonb_typeof(a -> 'new_value'), '') not in ('string', 'null')
      or jsonb_typeof(a -> 'agree') is distinct from 'boolean'
  ) or exists (
    select 1 from jsonb_array_elements(p_answers) a
    group by lower(a ->> 'task_id'), a ->> 'field' having count(*) > 1
  ) then
    raise exception 'answers_invalid';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not exists (
      select 1 from public.plan_changes c
      where c.project_id = p_project_id and c.user_id = v_user_id
        and c.task_id::text = lower(a ->> 'task_id') and c.field = a ->> 'field'
        and c.new_value is not distinct from a ->> 'new_value'
    )
  ) then
    raise exception 'changes_outdated';
  end if;

  for v_answer in
    select (a ->> 'task_id')::uuid as task_id, a ->> 'field' as field,
      a ->> 'new_value' as new_value, (a ->> 'agree')::boolean as agree
    from jsonb_array_elements(p_answers) a
  loop
    if v_answer.agree then
      delete from public.plan_refusals r
      where r.project_id = p_project_id and r.user_id = v_user_id
        and r.task_id = v_answer.task_id and r.field = v_answer.field;

      -- A new row is always an added task; otherwise only the answered field moves.
      insert into public.plan_baselines as b
        (project_id, user_id, task_id, owner, hours, deadline, removed)
      select t.project_id, v_user_id, t.id, t.current_owner, t.agreed_hours, t.deadline,
        t.status = 'removed'
      from public.tasks t where t.id = v_answer.task_id
      on conflict (project_id, user_id, task_id) do update
      set owner = case when v_answer.field in ('added', 'owner') then excluded.owner else b.owner end,
        hours = case when v_answer.field in ('added', 'hours') then excluded.hours else b.hours end,
        deadline = case when v_answer.field in ('added', 'deadline')
          then excluded.deadline else b.deadline end,
        removed = excluded.removed;
    else
      insert into public.plan_refusals (project_id, user_id, task_id, field, refused_value)
      values (p_project_id, v_user_id, v_answer.task_id, v_answer.field, v_answer.new_value)
      on conflict (project_id, user_id, task_id, field) do update
      set refused_value = excluded.refused_value;
    end if;
  end loop;

  -- A no leaves the difference in place, so it is not an agreement either.
  if exists (
    select 1 from public.plan_changes c
    where c.project_id = p_project_id and c.user_id = v_user_id
  ) or not exists (
    select 1 from public.tasks t where t.project_id = p_project_id and t.status <> 'removed'
  ) then
    return;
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

-- Brings a removed task back to its old owner, or open if they are gone.
create function public.restore_task(p_task_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_project_id uuid;
  v_task public.tasks;
  v_old_owner uuid;
  v_owner uuid;
begin
  -- lock_task refuses removed tasks, so the same steps are here.
  select t.project_id into v_project_id from public.tasks t where t.id = p_task_id;
  perform 1 from public.projects p where p.id = v_project_id for no key update;
  if not public.is_leader(v_project_id) then
    raise exception 'not_leader';
  end if;
  select t.* into v_task from public.tasks t where t.id = p_task_id for update;
  if v_task.status <> 'removed' then
    raise exception 'task_not_removed';
  end if;
  -- The final deadline may have moved. A deadline that has passed is fine, as
  -- for any other late task.
  if v_task.deadline > (select p.final_deadline from public.projects p where p.id = v_project_id) then
    raise exception 'deadline_after_final';
  end if;

  -- remove_task clears the owner and keeps it in the log.
  select (l.details ->> 'owner')::uuid into v_old_owner
  from public.activity_log l
  where l.project_id = v_project_id and l.task_id = p_task_id and l.action = 'task_removed'
  order by l.occurred_at desc limit 1;
  if public.is_active_member(v_project_id, v_old_owner) then
    v_owner := v_old_owner;
  end if;

  update public.tasks
  set current_owner = v_owner, status = case when v_owner is null then 'open' else 'assigned' end
  where id = p_task_id;
  if v_owner is distinct from v_old_owner then
    -- Bringing it back without its owner is the leader's change too.
    update public.plan_baselines b set owner = null
    where b.project_id = v_project_id and b.user_id = v_user_id and b.task_id = p_task_id;
  end if;

  insert into public.activity_log (project_id, actor_id, action, task_id, details)
  values (v_project_id, v_user_id, 'task_restored', p_task_id,
    jsonb_build_object('title', v_task.title, 'owner', v_owner));
  perform public.reopen_plan(v_project_id, v_user_id, p_task_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants (replaced functions keep theirs)
-- ---------------------------------------------------------------------------

revoke execute on function public.save_editor_baseline() from public, anon, authenticated;

revoke execute on function
  public.answer_plan_changes(uuid, jsonb), public.restore_task(uuid)
from public, anon;
grant execute on function
  public.answer_plan_changes(uuid, jsonb), public.restore_task(uuid)
to authenticated;
