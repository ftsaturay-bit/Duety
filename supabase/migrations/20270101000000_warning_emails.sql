-- Stage 2 step 3: emails for the warnings in public.notices.
-- pg_cron looks for waiting ones and pg_net calls the site's /api/send-emails.
-- That route claims them, sends one email per person and reports each result.
-- Off until the site's address and secret are saved in Supabase Vault.

-- Which email a notice went out in. No read grant, like the other email fields.
alter table public.notices add column email_id uuid;

-- One row per email the site was given to send. Only for the daily limit.
create table public.email_tries (
  id uuid primary key default gen_random_uuid(),
  claimed_at timestamptz not null
);
alter table public.email_tries enable row level security;
revoke all on table public.email_tries from anon, authenticated, service_role;

-- An "at risk" warning whose task got fewer hours: not true now, but it can be
-- again. It waits, because the same warning is never made twice.
create function public.is_early_notice(p_kind text, p_task_id uuid, p_now timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_kind = 'at_risk' and p_now < t.deadline - t.agreed_hours * 1.25 * interval '1 hour'
  from public.tasks t where t.id = p_task_id;
$$;

-- Gives the site a batch: one email per person, with everything waiting for them.
-- p_now is only for tests.
create function public.claim_warning_emails(p_limit integer, p_now timestamptz default null)
returns table (email_id uuid, address text, items jsonb)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := coalesce(p_now, clock_timestamp());
  v_left integer;
  v_user_id uuid;
  v_email_id uuid;
begin
  -- Quiet from 10 PM to 7 AM.
  if extract(hour from v_now at time zone 'Asia/Manila') not between 7 and 21 then
    return;
  end if;
  -- See mark_notices_read. Also one claim at a time, so a person's warnings are
  -- never split over two emails.
  perform pg_advisory_xact_lock(hashtext('change_notices'));

  -- Drop what no longer matters. The same rules as whyOutdated in lib/notices.ts,
  -- plus: a new countdown, a passed deadline and someone who left.
  update public.notices n set email_status = 'dropped'
  where n.email_status = 'waiting' and (
    -- Covers the night and a short outage. Switching emails on never sends old ones.
    (n.created_at <= v_now - interval '12 hours' and not public.is_early_notice(n.kind, n.task_id, v_now))
    or not exists (
      select 1 from public.tasks t
      join public.members m on m.project_id = t.project_id and m.user_id = n.user_id
        and m.accepted_at is not null and m.left_at is null
      join auth.users u on u.id = n.user_id and u.email <> ''
      where t.id = n.task_id and t.warn_from = n.warn_from
        and t.status in ('open', 'assigned', 'changes_requested')
        and v_now < t.deadline
        and (n.kind <> 'nudge' or t.current_owner = n.user_id)
    )
  );
  -- Of several warnings about one task, only the latest kind.
  update public.notices n set email_status = 'dropped'
  where n.email_status = 'waiting' and exists (
    select 1 from public.notices l
    where l.task_id = n.task_id and l.user_id = n.user_id and l.warn_from = n.warn_from
      and l.email_status <> 'dropped'
      and not (l.email_status = 'waiting' and public.is_early_notice(l.kind, l.task_id, v_now))
      and array_position(array['nudge', 'group_alert', 'at_risk'], l.kind)
        > array_position(array['nudge', 'group_alert', 'at_risk'], n.kind)
  );

  -- 300 emails in any 24 hours, the way Gmail counts. Failed tries count too.
  delete from public.email_tries where claimed_at <= v_now - interval '24 hours';
  select 300 - count(*) into v_left from public.email_tries;

  for v_user_id in
    select n.user_id from public.notices n
    where n.email_status = 'waiting' and not public.is_early_notice(n.kind, n.task_id, v_now)
    group by n.user_id order by min(n.created_at), n.user_id
    limit greatest(least(p_limit, v_left), 0)
  loop
    insert into public.email_tries (claimed_at) values (v_now) returning id into v_email_id;
    update public.notices n
    set email_status = 'claimed', email_id = v_email_id, email_claimed_at = v_now,
      email_attempts = n.email_attempts + 1
    where n.user_id = v_user_id and n.email_status = 'waiting'
      and not public.is_early_notice(n.kind, n.task_id, v_now);

    return query
    select v_email_id, u.email::text, jsonb_agg(jsonb_build_object(
      'kind', n.kind,
      'project', p.name,
      'task', jsonb_build_object('title', t.title, 'agreed_hours', t.agreed_hours,
        'deadline', t.deadline, 'status', t.status, 'current_owner', t.current_owner)
    ) order by p.name, p.id, t.deadline, t.id)
    from public.notices n
    join public.tasks t on t.id = n.task_id
    join public.projects p on p.id = n.project_id
    join auth.users u on u.id = n.user_id
    where n.email_id = v_email_id
    group by u.email;
  end loop;
end;
$$;

-- What happened to a claimed email:
--   sent      the mail server took it
--   refused   it surely didn't go out: tried again, 3 times at most
--   unclear   it may have gone out: never sent again, the bell still has it
--   untried   the site ran out of time: goes back as if never claimed
create function public.finish_warning_email(p_email_id uuid, p_result text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('change_notices'));
  update public.notices n
  set email_status = case p_result
      when 'sent' then 'sent'
      when 'refused' then case when n.email_attempts < 3 then 'waiting' else 'failed' end
      when 'unclear' then 'failed'
      when 'untried' then 'waiting'
    end,
    email_attempts = n.email_attempts - case when p_result = 'untried' then 1 else 0 end
  where n.email_id = p_email_id and n.email_status = 'claimed';
  if found and p_result = 'untried' then
    delete from public.email_tries where id = p_email_id;
  end if;
end;
$$;

-- Asks the site to send, if there is anything to send. p_now is only for tests.
create function public.request_warning_emails(p_now timestamptz default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, clock_timestamp());
  v_site text;
  v_secret text;
begin
  perform pg_advisory_xact_lock(hashtext('change_notices'));
  -- The site stopped before reporting (it gets a minute at most). The email may
  -- have gone out, so it is not sent again.
  update public.notices set email_status = 'failed'
  where email_status = 'claimed' and email_claimed_at < v_now - interval '5 minutes';

  if extract(hour from v_now at time zone 'Asia/Manila') not between 7 and 21
    or not exists (
      select 1 from public.notices n
      where n.email_status = 'waiting' and not public.is_early_notice(n.kind, n.task_id, v_now)
    ) then
    return;
  end if;

  -- The on/off switch: without both, nothing is called.
  select decrypted_secret into v_site from vault.decrypted_secrets where name = 'warning_email_site';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'warning_email_secret';
  if coalesce(v_site, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_site, '/') || '/api/send-emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 60000
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function
  public.is_early_notice(text, uuid, timestamptz),
  public.claim_warning_emails(integer, timestamptz), public.finish_warning_email(uuid, text),
  public.request_warning_emails(timestamptz)
from public, anon, authenticated, service_role;
grant execute on function
  public.claim_warning_emails(integer, timestamptz), public.finish_warning_email(uuid, text)
to service_role;

-- pg_net's queue holds the secret until the call goes out, about a second.
-- pg_net also grants everything to PUBLIC, as an owner this migration cannot
-- overrule. What keeps members out is that the API does not serve this schema:
-- never add "net" (or "vault") to the exposed schemas.
create extension if not exists pg_net with schema extensions;
revoke all on schema net from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Five minutes after each run of run-warnings
-- ---------------------------------------------------------------------------

select cron.schedule('send-warning-emails', '5-59/10 * * * *', 'select public.request_warning_emails()');
