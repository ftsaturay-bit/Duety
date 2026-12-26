-- Test data for the LOCAL database only. `npm run db:reset` wipes and reloads it.
-- Sign in as ana@duety.test, ben@duety.test, cora@duety.test or dan@duety.test.
-- Codes arrive in the test inbox at http://127.0.0.1:44324, nothing is really sent.
-- One school group making a short video. They planned the work and are confirming it.
-- Dates count from the day of loading, so reload when they have passed.
-- Makes the calls after it run as this person.
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

do $$
declare
  ana uuid := '5eed0000-0000-4000-8000-00000000000a';
  ben uuid := '5eed0000-0000-4000-8000-00000000000b';
  cora uuid := '5eed0000-0000-4000-8000-00000000000c';
  dan uuid := '5eed0000-0000-4000-8000-00000000000d';
  person record;
  video uuid;
  token text;
  -- 8 PM today in the Philippines. Deadlines are this plus some days.
  tonight timestamptz := (date_trunc('day', now() at time zone 'Asia/Manila') + interval '20 hours') at time zone 'Asia/Manila';
begin
  if exists (select 1 from auth.users) then
    raise exception 'This database already has accounts. Test data is for an empty local database.';
  end if;

  -- People. Auth needs the empty strings: it can't read null tokens.
  for person in
    select * from (values (ana, 'Ana', 'Reyes'), (ben, 'Ben', 'Cruz'), (cora, 'Cora', 'Santos'), (dan, 'Dan', 'Lim'))
      p (id, name, surname)
  loop
    insert into auth.users
      (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
       created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values
      ('00000000-0000-0000-0000-000000000000', person.id, 'authenticated', 'authenticated',
       lower(person.name) || '@duety.test', now(), '{"provider":"email","providers":["email"]}',
       jsonb_build_object('full_name', person.name || ' ' || person.surname), now(), now(), '', '', '', '');
    insert into auth.identities
      (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values
      (person.id::text, person.id,
       jsonb_build_object('sub', person.id, 'email', lower(person.name) || '@duety.test'),
       'email', now(), now(), now());
  end loop;
  update public.profiles set age_confirmed_at = now();

  -- Ana starts the project and everyone joins.
  perform pg_temp.act_as(ana);
  video := public.create_project('Short Video Project', tonight + interval '14 days', 'prof@duety.test', 'majority');
  select p.invite_token into token from public.projects p where p.id = video;
  perform pg_temp.act_as(ben);
  perform public.accept_invite(token);
  perform pg_temp.act_as(cora);
  perform public.accept_invite(token);
  perform pg_temp.act_as(dan);
  perform public.accept_invite(token);

  -- Ana gives out job titles and tasks. Hours follow lib/estimate.ts.
  perform pg_temp.act_as(ana);
  perform public.set_job_title(m.id, t.title)
  from (values (ana, 'Director'), (ben, 'Camera'), (cora, 'Editor'), (dan, 'Storyboard artist')) t (id, title)
  join public.members m on m.user_id = t.id and m.project_id = video;
  perform public.create_task(video, 'Write the script', 'M', 'medium', 3, tonight + interval '1 day', ana);
  perform public.create_task(video, 'Find a place to film', 'S', 'easy', 0.75, tonight + interval '2 days', ben);
  perform public.create_task(video, 'Draw the storyboard', 'M', 'easy', 2.25, tonight + interval '3 days', dan);
  perform public.create_task(video, 'Film the scenes', 'L', 'medium', 5, tonight + interval '6 days', ben);
  perform public.create_task(video, 'Record the voice-over', 'S', 'medium', 1, tonight + interval '7 days', dan);
  perform public.create_task(video, 'Edit the video', 'L', 'hard', 6.25, tonight + interval '10 days', cora);
  perform public.create_task(video, 'Add subtitles', 'M', 'easy', 2.25, tonight + interval '11 days');
  perform public.create_task(video, 'Final check and submit', 'S', 'medium', 1, tonight + interval '13 days', ana);

  -- Two of four agree with the plan. One more confirms it.
  perform pg_temp.act_as(ben);
  perform public.confirm_plan(video);
  perform pg_temp.act_as(cora);
  perform public.confirm_plan(video);

  -- Everything above was logged at one moment. Spread it out, 3 hours apart.
  alter table public.activity_log disable trigger activity_log_no_update_delete;
  update public.activity_log l set occurred_at = now() - (s.back * interval '3 hours')
  from (select id, row_number() over (order by ctid desc) as back from public.activity_log) s
  where s.id = l.id;
  alter table public.activity_log enable trigger activity_log_no_update_delete;
end;
$$;
