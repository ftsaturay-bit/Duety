-- Stage 1a step 4: create a project, join by invite link, leave, job titles.
-- Errors the app maps are raised with code P0001 and a fixed message, e.g.
-- 'invite_not_found'. The invite token must never go into activity_log.

-- The signed-in caller, or an error if they haven't confirmed their age.
-- Internal: only the functions below call it.
create function public.require_confirmed_user()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'not_signed_in';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.age_confirmed_at is not null
  ) then
    raise exception 'age_not_confirmed';
  end if;
  return v_user_id;
end;
$$;

create function public.create_project(
  p_name text,
  p_final_deadline timestamptz,
  p_prof_email text,
  p_approval_mode text,
  p_approval_count integer default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_name text := coalesce(btrim(p_name, E' \t\r\n'), '');
  v_prof_email text := coalesce(btrim(p_prof_email, E' \t\r\n'), '');
  v_project_id uuid;
begin
  if v_name = '' or length(v_name) > 120 then
    raise exception 'name_invalid';
  end if;
  if p_final_deadline is null or p_final_deadline <= now() or p_final_deadline = 'infinity' then
    raise exception 'deadline_invalid';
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

  insert into public.projects
    (name, final_deadline, prof_email, approval_mode, approval_count, created_by)
  values
    (v_name, p_final_deadline, v_prof_email, p_approval_mode, p_approval_count, v_user_id)
  returning id into v_project_id;

  insert into public.members (project_id, user_id, role, accepted_at)
  values (v_project_id, v_user_id, 'leader', now());

  insert into public.activity_log (project_id, actor_id, action, details)
  values (v_project_id, v_user_id, 'project_created', jsonb_build_object(
    'name', v_name,
    'final_deadline', p_final_deadline,
    'prof_email', v_prof_email,
    'approval_mode', p_approval_mode,
    'approval_count', p_approval_count
  ));

  return v_project_id;
end;
$$;

-- What the join page shows. The first visit records the person as pending.
-- Someone who left is shown as pending, so they can accept again.
create function public.open_invite(p_token text)
returns table (
  project_id uuid,
  project_name text,
  leader_name text,
  final_deadline timestamptz,
  prof_email text,
  approval_mode text,
  approval_count integer,
  state text
)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_project_id uuid;
begin
  select p.id into v_project_id from public.projects p where p.invite_token = p_token;
  if v_project_id is null then
    raise exception 'invite_not_found';
  end if;

  -- No conflict target: naming project_id here would clash with the output column.
  insert into public.members (project_id, user_id)
  values (v_project_id, v_user_id)
  on conflict do nothing;
  if found then
    insert into public.activity_log (project_id, actor_id, action)
    values (v_project_id, v_user_id, 'invite_opened');
  end if;

  return query
    select p.id, p.name, leader.name, p.final_deadline, p.prof_email,
      p.approval_mode, p.approval_count,
      case when m.accepted_at is not null and m.left_at is null
        then 'accepted' else 'pending' end
    from public.projects p
    join public.members m on m.project_id = p.id and m.user_id = v_user_id
    join public.members lm on lm.project_id = p.id and lm.role = 'leader'
    join public.profiles leader on leader.id = lm.user_id
    where p.id = v_project_id;
end;
$$;

create function public.accept_invite(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_project_id uuid;
  v_member public.members;
begin
  -- Checks the token and makes sure the caller has a members row.
  select i.project_id into v_project_id from public.open_invite(p_token) i;

  -- The lock makes a double click wait, then see the row as already accepted.
  select m.* into v_member from public.members m
  where m.project_id = v_project_id and m.user_id = v_user_id
  for update;

  if v_member.accepted_at is null or v_member.left_at is not null then
    update public.members
    set accepted_at = coalesce(accepted_at, now()), left_at = null
    where id = v_member.id;

    insert into public.activity_log (project_id, actor_id, action)
    values (v_project_id, v_user_id,
      case when v_member.left_at is null then 'invite_accepted' else 'member_rejoined' end);
  end if;

  return v_project_id;
end;
$$;

create function public.leave_project(p_project_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
begin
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
end;
$$;

create function public.set_job_title(p_member_id uuid, p_job_title text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := public.require_confirmed_user();
  v_title text := nullif(btrim(p_job_title, E' \t\r\n'), '');
  v_member public.members;
begin
  select m.* into v_member from public.members m where m.id = p_member_id for update;
  -- Same error for an unknown member, so outsiders can't probe for ids.
  if not found or not public.is_leader(v_member.project_id) then
    raise exception 'not_leader';
  end if;
  if length(v_title) > 80 then
    raise exception 'job_title_invalid';
  end if;
  if v_title is not distinct from v_member.job_title then
    return;
  end if;

  update public.members set job_title = v_title where id = p_member_id;

  insert into public.activity_log (project_id, actor_id, action, details)
  values (v_member.project_id, v_user_id, 'job_title_changed', jsonb_build_object(
    'user_id', v_member.user_id, 'from', v_member.job_title, 'to', v_title
  ));
end;
$$;

revoke execute on function public.require_confirmed_user() from public, anon, authenticated;

revoke execute on function
  public.create_project(text, timestamptz, text, text, integer),
  public.open_invite(text), public.accept_invite(text),
  public.leave_project(uuid), public.set_job_title(uuid, text)
from public, anon;
grant execute on function
  public.create_project(text, timestamptz, text, text, integer),
  public.open_invite(text), public.accept_invite(text),
  public.leave_project(uuid), public.set_job_title(uuid, text)
to authenticated;

-- Job titles now change only through set_job_title, so every change is logged.
revoke update (job_title) on public.members from authenticated;
drop policy "members: leader sets job titles" on public.members;
