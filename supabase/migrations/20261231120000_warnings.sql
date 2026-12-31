-- Stage 2 step 1: a timer that warns people before a task is late.
-- Three warnings per countdown: a private nudge to the owner, then a group
-- alert, then "at risk" at the last safe start. Everyone can read the activity
-- log, so the nudge never goes there, or anywhere else others can read.

-- ---------------------------------------------------------------------------
-- When the countdown began
-- ---------------------------------------------------------------------------

-- Tasks that exist now start counting from this migration, so nothing is sent
-- in a burst. No read grant: the app never shows it.
alter table public.tasks add column warn_from timestamptz not null default now();

create function public.restart_warnings()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.warn_from := clock_timestamp();
  return new;
end;
$$;

create trigger tasks_restart_warnings
  before update of current_owner, deadline, status on public.tasks
  for each row when (
    new.current_owner is distinct from old.current_owner
    or new.deadline is distinct from old.deadline
    or (new.status = 'changes_requested' and old.status <> 'changes_requested')
    or (old.status = 'removed' and new.status <> 'removed')
  )
  execute function public.restart_warnings();

-- ---------------------------------------------------------------------------
-- Notices: one row per person per warning
-- ---------------------------------------------------------------------------

-- user_id points at profiles, not members: a foreign key locks the row it points
-- at, and members can see that on a members row (its hidden xmax column). It
-- would show who was nudged.
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  task_id uuid not null references public.tasks (id),
  user_id uuid not null references public.profiles (id),
  kind text not null check (kind in ('nudge', 'group_alert', 'at_risk')),
  warn_from timestamptz not null, -- the countdown it belongs to
  created_at timestamptz not null,
  read_at timestamptz,
  -- For the emails in step 3. No read grant.
  email_status text not null default 'waiting'
    check (email_status in ('waiting', 'claimed', 'sent', 'failed', 'dropped')),
  email_attempts integer not null default 0,
  email_claimed_at timestamptz,
  unique (task_id, kind, warn_from, user_id)
);
create index on public.notices (user_id, created_at);

alter table public.notices enable row level security;
revoke all on table public.notices from anon, authenticated;
grant select (id, project_id, task_id, user_id, kind, created_at, read_at)
  on public.notices to authenticated;

create policy "notices: own, as an active member" on public.notices
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_member(project_id));

-- Marks the caller's notices read up to the newest one on their screen, given by
-- id because a JS Date drops microseconds. The order is created_at, then id.
create function public.mark_notices_read(p_newest_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
begin
  -- Everything that updates notices takes this lock, so the emails and the bell
  -- never wait for each other's rows (a deadlock).
  perform pg_advisory_xact_lock(hashtext('change_notices'));
  update public.notices n set read_at = clock_timestamp()
  where n.user_id = v_user_id and n.read_at is null and public.is_member(n.project_id)
    and (n.created_at, n.id) <= (
      select s.created_at, s.id from public.notices s
      where s.id = p_newest_id and s.user_id = v_user_id
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- The timer
-- ---------------------------------------------------------------------------

-- No row if the last safe start had already passed when the countdown began.
-- Same last safe start as in lib/estimate.ts and check_task_hours.
create function public.warning_times(p_warn_from timestamptz, p_deadline timestamptz, p_hours numeric)
returns table (nudge_at timestamptz, group_alert_at timestamptz, at_risk_at timestamptz)
language sql stable set search_path = ''
as $$
  select s.at - interval '48 hours' * g.scale, s.at - interval '24 hours' * g.scale, s.at
  from (select p_deadline - p_hours * 1.25 * interval '1 hour' as at) s
  cross join lateral (
    -- Under 72 hours to go, the gaps shrink to fit.
    select least(1, extract(epoch from s.at - p_warn_from) / (72 * 3600)) as scale
  ) g
  where s.at > p_warn_from;
$$;

-- Who still has to be told what: only the latest warning of each task, so a
-- timer that was down never sends a pile.
create function public.due_warnings(p_now timestamptz, p_project_id uuid default null)
returns table (project_id uuid, task_id uuid, user_id uuid, kind text, warn_from timestamptz)
language sql stable security definer set search_path = ''
as $$
  select t.project_id, t.id, m.user_id, k.kind, t.warn_from
  from public.tasks t
  cross join lateral public.warning_times(t.warn_from, t.deadline, t.agreed_hours) w
  cross join lateral (
    select case
      when p_now >= w.at_risk_at then 'at_risk'
      when p_now >= w.group_alert_at then 'group_alert'
      when p_now >= w.nudge_at then 'nudge'
    end as kind
  ) k
  join public.members m
    on m.project_id = t.project_id and m.accepted_at is not null and m.left_at is null
    and (k.kind <> 'nudge' or m.user_id = t.current_owner)
  where k.kind is not null and (p_project_id is null or t.project_id = p_project_id)
    and t.status in ('open', 'assigned', 'changes_requested')
    and p_now < t.deadline
    -- Fewer hours move the times later. That must not bring back a milder warning.
    and not exists (
      select 1 from public.notices n
      where n.task_id = t.id and n.warn_from = t.warn_from and (
        (n.user_id = m.user_id and n.kind = k.kind)
        or array_position(array['nudge', 'group_alert', 'at_risk'], n.kind)
          > array_position(array['nudge', 'group_alert', 'at_risk'], k.kind)
      )
    );
$$;

-- p_now is only for tests.
-- shortcut: project locks last until the whole run ends; split the run into
-- batches if it ever takes more than a second or two.
create function public.run_warnings(p_now timestamptz default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz;
  v_project_id uuid;
begin
  if not pg_try_advisory_xact_lock(hashtext('run_warnings')) then
    return;
  end if;
  -- After the lock, so a later run always has a later time.
  v_now := coalesce(p_now, clock_timestamp());

  -- Projects with nothing to send are not locked at all.
  for v_project_id in
    select distinct d.project_id from public.due_warnings(v_now) d order by d.project_id
  loop
    begin
      -- Someone is changing it: the next run gets it.
      perform 1 from public.projects p where p.id = v_project_id for no key update skip locked;
      if not found then
        continue;
      end if;

      -- Asked again after the lock, so it sees what the last change saved.
      with added as (
        insert into public.notices (project_id, task_id, user_id, kind, warn_from, created_at)
        select d.project_id, d.task_id, d.user_id, d.kind, d.warn_from, v_now
        from public.due_warnings(v_now, v_project_id) d
        on conflict do nothing
        returning task_id, kind, warn_from
      )
      insert into public.activity_log (project_id, action, task_id, occurred_at)
      select distinct v_project_id, 'task_' || a.kind, a.task_id, v_now
      from added a
      -- This only sees notices from earlier runs. If there are any, someone
      -- joined later: they are told, but the log already has the warning.
      where a.kind <> 'nudge' and not exists (
        select 1 from public.notices n
        where n.task_id = a.task_id and n.kind = a.kind and n.warn_from = a.warn_from
      );
    exception when others then
      -- The code only: the message could hold someone's data.
      raise warning 'run_warnings: project % failed with %', v_project_id, sqlstate;
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function
  public.restart_warnings(), public.warning_times(timestamptz, timestamptz, numeric),
  public.due_warnings(timestamptz, uuid), public.run_warnings(timestamptz)
from public, anon, authenticated;

revoke execute on function public.mark_notices_read(uuid) from public, anon;
grant execute on function public.mark_notices_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Every 10 minutes
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron with schema pg_catalog;
revoke all on schema cron from public, anon, authenticated;
select cron.schedule('run-warnings', '*/10 * * * *', 'select public.run_warnings()');
