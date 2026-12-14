-- Nexum | catálogo aprovado e agenda de 30 minutos.
-- Execute primeiro em um Supabase separado. Não cria perfis reais ou envia mensagens.
begin;

create table public.nexum_mentor_profiles (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 80),
  bio text not null check (char_length(trim(bio)) between 10 and 600),
  subjects text[] not null check (
    cardinality(subjects) between 1 and 8 and array_position(subjects, null) is null
    and subjects <@ array['Matemática','Física','Química','Biologia','Redação','Português','História',
      'Programação','Inglês','Espanhol','Filosofia','Sociologia','Geografia','Artes']::text[]
  ),
  photo_path text check (photo_path ~ '^assets/mentores/[A-Za-z0-9_-]+[.](jpg|jpeg|png|webp)$'),
  publication_consent_at timestamptz,
  approved_at timestamptz,
  check (approved_at is null or publication_consent_at is not null)
);

create table public.nexum_mentor_slots (
  id uuid primary key default gen_random_uuid(),
  mentor_profile_id uuid not null references public.nexum_mentor_profiles(id) on delete cascade,
  starts_at timestamptz not null check (isfinite(starts_at)),
  retired_at timestamptz,
  unique (mentor_profile_id, starts_at)
);

create table public.nexum_bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.nexum_mentor_slots(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','declined','cancelled')),
  meet_url text check (meet_url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
  created_at timestamptz not null default now(),
  check (meet_url is null or status = 'confirmed')
);

create unique index nexum_slot_one_booking on public.nexum_bookings(slot_id)
  where status in ('pending','confirmed');
create index nexum_student_bookings on public.nexum_bookings(student_id, created_at desc);

alter table public.nexum_mentor_profiles enable row level security;
alter table public.nexum_mentor_slots enable row level security;
alter table public.nexum_bookings enable row level security;
revoke all on public.nexum_mentor_profiles, public.nexum_mentor_slots, public.nexum_bookings
  from public, anon, authenticated;

-- Visitantes também podem ver perfis autorizados. Não retorna e-mail ou ID de conta.
create function public.nexum_mentor_catalog(p_subject text default null, p_date date default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) order by p.display_name, p.id),'[]'::jsonb)
  from (
    select m.id, m.display_name, m.bio, m.subjects, m.photo_path, open_slots.slots
    from public.nexum_mentor_profiles m join auth.users u on u.id=m.mentor_id
    cross join lateral (
      select coalesce(jsonb_agg(to_jsonb(v) order by v.starts_at),'[]'::jsonb) as slots
      from (
        select s.id, s.starts_at from public.nexum_mentor_slots s
        where s.mentor_profile_id=m.id and s.retired_at is null
          and s.starts_at > now()
          and (p_date is null or (s.starts_at at time zone 'America/Sao_Paulo')::date = p_date)
          and not exists (
            select 1 from public.nexum_bookings b where b.slot_id=s.id and b.status in ('pending','confirmed')
          )
        order by s.starts_at limit 12
      ) v
    ) open_slots
    where m.approved_at is not null and m.publication_consent_at is not null
      and u.email_confirmed_at is not null
      and (p_subject is null or p_subject = any(m.subjects))
      and (p_date is null or open_slots.slots <> '[]'::jsonb)
    order by m.display_name,m.id limit 40
  ) p;
$$;

create function public.nexum_agenda_mine()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mentor_enabled', exists (select 1 from public.nexum_mentor_profiles m
      where m.mentor_id=auth.uid() and m.approved_at is not null),
    'bookings', coalesce((select jsonb_agg(to_jsonb(v) order by v.starts_at desc) from (
      select b.id, s.starts_at, b.subject, b.status, m.display_name as mentor_name,
        m.mentor_id=auth.uid() as is_mentor, b.meet_url
      from public.nexum_bookings b join public.nexum_mentor_slots s on s.id=b.slot_id
      join public.nexum_mentor_profiles m on m.id=s.mentor_profile_id
      where auth.uid() in (b.student_id,m.mentor_id)
      order by s.starts_at desc limit 100
    ) v),'[]'::jsonb),
    'open_slots', coalesce((select jsonb_agg(to_jsonb(w) order by w.starts_at) from (
      select s.id,s.starts_at from public.nexum_mentor_slots s
      join public.nexum_mentor_profiles m on m.id=s.mentor_profile_id
      where m.mentor_id=auth.uid() and s.retired_at is null and s.starts_at > now()
        and not exists (select 1 from public.nexum_bookings b where b.slot_id=s.id
          and b.status in ('pending','confirmed'))
      order by s.starts_at limit 30
    ) w),'[]'::jsonb)
  );
$$;

create function public.nexum_agenda_offer(p_start timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare profile uuid;
begin
  select m.id into profile from public.nexum_mentor_profiles m join auth.users u on u.id=m.mentor_id
    where m.mentor_id=auth.uid() and m.approved_at is not null and u.email_confirmed_at is not null
    for update of m;
  if profile is null then raise exception 'Somente mentores aprovados podem oferecer horários.' using errcode='42501'; end if;
  if p_start is null or not isfinite(p_start) or p_start <= now() + interval '5 minutes'
     or p_start > now() + interval '60 days' or mod(extract(epoch from p_start),1800) <> 0 then
    raise exception 'Escolha um horário futuro em intervalos de 30 minutos, nos próximos 60 dias.';
  end if;
  if (select count(*) from public.nexum_mentor_slots where mentor_profile_id=profile
      and retired_at is null and starts_at > now()) >= 30 then
    raise exception 'Limite de horários futuros atingido.';
  end if;
  insert into public.nexum_mentor_slots(mentor_profile_id,starts_at) values (profile,p_start)
    on conflict (mentor_profile_id,starts_at) do update set retired_at=null
    where public.nexum_mentor_slots.retired_at is not null;
end;
$$;

create function public.nexum_agenda_withdraw(p_slot uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare selected_slot uuid;
begin
  select s.id into selected_slot from public.nexum_mentor_slots s
    join public.nexum_mentor_profiles m on m.id=s.mentor_profile_id
    where s.id=p_slot and m.mentor_id=auth.uid() and s.starts_at>now()
    for update of s;
  if selected_slot is null then raise exception 'Horário indisponível.' using errcode='42501'; end if;
  if exists (select 1 from public.nexum_bookings where slot_id=p_slot and status in ('pending','confirmed')) then
    raise exception 'Resolva o pedido vinculado antes de retirar o horário.';
  end if;
  update public.nexum_mentor_slots set retired_at=now() where id=selected_slot;
end;
$$;

create function public.nexum_agenda_request(p_slot uuid, p_subject text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mentor uuid; topics text[]; moment timestamptz;
begin
  if me is null or not exists (select 1 from auth.users where id=me and email_confirmed_at is not null) then
    raise exception 'Entre com uma conta confirmada.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nexum-agenda:' || me::text,0));
  if (select count(*) from public.nexum_bookings where student_id=me
      and created_at > now()-interval '1 hour') >= 6 then
    raise exception 'Limite de pedidos atingido. Tente mais tarde.';
  end if;
  if (select count(*) from public.nexum_bookings b join public.nexum_mentor_slots s on s.id=b.slot_id
      where b.student_id=me and b.status='pending' and s.starts_at>now()) >= 3 then
    raise exception 'Você já tem três pedidos pendentes.';
  end if;
  select m.mentor_id,m.subjects,s.starts_at into mentor,topics,moment
    from public.nexum_mentor_slots s join public.nexum_mentor_profiles m on m.id=s.mentor_profile_id
    join auth.users u on u.id=m.mentor_id
    where s.id=p_slot and s.retired_at is null and s.starts_at>now()
      and m.approved_at is not null and m.publication_consent_at is not null
      and u.email_confirmed_at is not null for update of s;
  if mentor is null or mentor=me or p_subject is null or not (p_subject=any(topics)) then
    raise exception 'Horário ou matéria indisponível.';
  end if;
  if exists (select 1 from public.nexum_bookings b join public.nexum_mentor_slots s on s.id=b.slot_id
      where b.student_id=me and b.status in ('pending','confirmed') and s.starts_at=moment) then
    raise exception 'Você já tem um pedido para esse horário.';
  end if;
  insert into public.nexum_bookings(slot_id,student_id,subject) values(p_slot,me,p_subject)
    on conflict (slot_id) where status in ('pending','confirmed') do nothing;
  if not found then raise exception 'Esse horário acabou de ficar indisponível.'; end if;
end;
$$;

create function public.nexum_agenda_decide(p_booking uuid, p_action text, p_meet text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare item record; me uuid := auth.uid();
begin
  select b.id,b.status,b.student_id,m.mentor_id,m.approved_at
    into item from public.nexum_bookings b
    join public.nexum_mentor_slots s on s.id=b.slot_id and s.starts_at>now()
    join public.nexum_mentor_profiles m on m.id=s.mentor_profile_id
    where b.id=p_booking and me in (b.student_id,m.mentor_id) for update of b;
  if item.id is null then raise exception 'Pedido indisponível.' using errcode='42501'; end if;
  if p_action='confirm' and item.mentor_id=me and item.approved_at is not null and item.status='pending' then
    if coalesce(p_meet,'') !~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' then
      raise exception 'Informe um link válido do Google Meet.';
    end if;
    update public.nexum_bookings set status='confirmed',meet_url=p_meet where id=item.id;
  elsif p_action='decline' and item.mentor_id=me and item.status='pending' then
    update public.nexum_bookings set status='declined' where id=item.id;
  elsif p_action='cancel' and item.status in ('pending','confirmed') then
    update public.nexum_bookings set status='cancelled',meet_url=null where id=item.id;
  else
    raise exception 'Esta ação não é permitida para este pedido.' using errcode='42501';
  end if;
end;
$$;

revoke all on function public.nexum_mentor_catalog(text,date),public.nexum_agenda_mine(),
  public.nexum_agenda_offer(timestamptz),public.nexum_agenda_withdraw(uuid),
  public.nexum_agenda_request(uuid,text),public.nexum_agenda_decide(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nexum_mentor_catalog(text,date) to anon,authenticated;
grant execute on function public.nexum_agenda_mine(),public.nexum_agenda_offer(timestamptz),
  public.nexum_agenda_withdraw(uuid),public.nexum_agenda_request(uuid,text),
  public.nexum_agenda_decide(uuid,text,text) to authenticated;
commit;
