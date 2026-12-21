-- Stage 1a step 2: core tables, access rules and the proof bucket.
-- The cloud project does not grant new tables to the API and turns RLS on,
-- so every table here enables RLS, revokes everything from anon and
-- authenticated, then grants authenticated only what it needs.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text,
  age_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  final_deadline timestamptz not null,
  prof_email text not null,
  approval_mode text not null check (approval_mode in ('leader', 'majority', 'count')),
  approval_count integer,
  invite_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  plan_confirmed_at timestamptz,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  check (
    (approval_mode = 'count' and approval_count is not null and approval_count >= 1)
    or (approval_mode <> 'count' and approval_count is null)
  )
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  user_id uuid not null references public.profiles (id),
  role text not null default 'member' check (role in ('leader', 'member')),
  job_title text,
  accepted_at timestamptz,
  left_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  title text not null check (btrim(title) <> ''),
  first_owner uuid,
  current_owner uuid, -- null = open for a member to pick
  size text not null check (size in ('S', 'M', 'L')),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  estimated_hours numeric not null check (estimated_hours > 0),
  agreed_hours numeric not null check (agreed_hours > 0 and agreed_hours <= 8),
  deadline timestamptz not null,
  status text not null default 'open'
    check (status in ('open', 'assigned', 'submitted', 'approved', 'changes_requested')),
  created_at timestamptz not null default now(),
  -- owners must be members of the same project
  foreign key (project_id, first_owner) references public.members (project_id, user_id),
  foreign key (project_id, current_owner) references public.members (project_id, user_id)
);

create table public.plan_confirmations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  user_id uuid not null,
  confirmed_at timestamptz not null default now(),
  unique (project_id, user_id),
  foreign key (project_id, user_id) references public.members (project_id, user_id)
);

create table public.proof (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  kind text not null check (kind in ('file', 'link')),
  storage_path text,
  url text,
  added_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (
    (kind = 'file' and storage_path is not null and url is null)
    or (kind = 'link' and url is not null and storage_path is null)
  )
);

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  voter_id uuid not null references public.profiles (id),
  choice text not null check (choice in ('approve', 'changes')),
  reason text,
  created_at timestamptz not null default now(),
  unique (task_id, voter_id),
  check (choice <> 'changes' or nullif(btrim(reason), '') is not null)
);

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  actor_id uuid references public.profiles (id), -- null = system
  action text not null,
  task_id uuid references public.tasks (id),
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index on public.members (user_id);
create index on public.tasks (project_id);
create index on public.proof (task_id);
create index on public.votes (task_id);
create index on public.activity_log (project_id, occurred_at);

-- ---------------------------------------------------------------------------
-- Grants: nothing by default, then only what each table needs
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.members enable row level security;
alter table public.tasks enable row level security;
alter table public.plan_confirmations enable row level security;
alter table public.proof enable row level security;
alter table public.votes enable row level security;
alter table public.activity_log enable row level security;

revoke all on table
  public.profiles, public.projects, public.members, public.tasks,
  public.plan_confirmations, public.proof, public.votes, public.activity_log
from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (name, age_confirmed_at) on public.profiles to authenticated;

grant select on public.projects to authenticated;
grant update (name, final_deadline, prof_email, approval_mode, approval_count)
  on public.projects to authenticated;

grant select on public.members to authenticated;
grant update (job_title) on public.members to authenticated;

grant select on public.tasks to authenticated;
grant select on public.plan_confirmations to authenticated;

grant select on public.proof to authenticated;
grant insert (task_id, kind, storage_path, url) on public.proof to authenticated;

grant select on public.activity_log to authenticated;
-- votes: no grants at all.

-- ---------------------------------------------------------------------------
-- Helpers (security definer so policies don't recurse through members' RLS)
-- ---------------------------------------------------------------------------

-- An accepted member who hasn't left. Pending invitees are not members yet.
create function public.is_member(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.project_id = p_project_id
      and m.user_id = (select auth.uid())
      and m.accepted_at is not null
      and m.left_at is null
  );
$$;

create function public.is_leader(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.project_id = p_project_id
      and m.user_id = (select auth.uid())
      and m.role = 'leader'
      and m.accepted_at is not null
      and m.left_at is null
  );
$$;

-- True if the other user has any members row in a project the caller is an
-- active member of (so the leader can see who hasn't accepted yet).
create function public.shares_project(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.members other
    join public.members me on me.project_id = other.project_id
    where other.user_id = p_user_id
      and me.user_id = (select auth.uid())
      and me.accepted_at is not null
      and me.left_at is null
  );
$$;

-- Storage path must be <project_id>/<task_id>/<file>, with the task in that
-- project and the caller an active member of it.
create function public.can_use_proof_object(p_name text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[] := string_to_array(p_name, '/');
begin
  if array_length(parts, 1) is distinct from 3 or parts[3] = '' then
    return false;
  end if;
  return exists (
    select 1 from public.tasks t
    where t.id = parts[2]::uuid
      and t.project_id = parts[1]::uuid
      and public.is_member(t.project_id)
  );
exception
  when invalid_text_representation then
    return false;
end;
$$;

revoke execute on function
  public.is_member(uuid), public.is_leader(uuid),
  public.shares_project(uuid), public.can_use_proof_object(text)
from public, anon;
grant execute on function
  public.is_member(uuid), public.is_leader(uuid),
  public.shares_project(uuid), public.can_use_proof_object(text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Policies (authenticated only; anon has no grants)
-- ---------------------------------------------------------------------------

create policy "profiles: self and people in my projects" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_project(id));

create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "projects: members read" on public.projects
  for select to authenticated
  using (public.is_member(id));

create policy "projects: leader updates" on public.projects
  for update to authenticated
  using (public.is_leader(id))
  with check (public.is_leader(id));

create policy "members: members read, invitee reads own row" on public.members
  for select to authenticated
  using (public.is_member(project_id) or user_id = (select auth.uid()));

create policy "members: leader sets job titles" on public.members
  for update to authenticated
  using (public.is_leader(project_id))
  with check (public.is_leader(project_id));

create policy "tasks: members read" on public.tasks
  for select to authenticated
  using (public.is_member(project_id));

create policy "plan_confirmations: members read" on public.plan_confirmations
  for select to authenticated
  using (public.is_member(project_id));

create policy "proof: members read" on public.proof
  for select to authenticated
  using (exists (
    select 1 from public.tasks t
    where t.id = task_id and public.is_member(t.project_id)
  ));

create policy "proof: current owner adds" on public.proof
  for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.current_owner = (select auth.uid())
        and public.is_member(t.project_id)
        and (kind = 'link' or storage_path like t.project_id || '/' || t.id || '/%')
    )
  );

create policy "activity_log: members read" on public.activity_log
  for select to authenticated
  using (public.is_member(project_id));

-- votes: RLS on, no policies, no grants.

-- ---------------------------------------------------------------------------
-- Activity log is append-only, for every role (owner and service role too)
-- ---------------------------------------------------------------------------

create function public.activity_log_block_changes()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'activity_log is append-only: % is not allowed', tg_op
    using errcode = 'P0001';
end;
$$;

create trigger activity_log_no_update_delete
  before update or delete on public.activity_log
  for each row execute function public.activity_log_block_changes();

create trigger activity_log_no_truncate
  before truncate on public.activity_log
  for each statement execute function public.activity_log_block_changes();

revoke execute on function public.activity_log_block_changes() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profile is created when an auth user is created
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Member'
    ),
    new.email
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Storage: private proof bucket, 10 MB per file, members only
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('proof', 'proof', false, 10485760)
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit;

create policy "proof bucket: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'proof' and public.can_use_proof_object(name));

create policy "proof bucket: members upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proof' and public.can_use_proof_object(name));
