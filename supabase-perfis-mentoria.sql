-- Nexum: publicação automática após verificar e-mail e obter o aceite do próprio mentor.
-- Execute só no ambiente de teste neste momento, após instalar a agenda.
begin;

create or replace function public.nexum_mentor_profile_portal()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from auth.users where id=me and email_confirmed_at is not null) then
    raise exception 'Conta confirmada obrigatória.' using errcode='42501';
  end if;
  return jsonb_build_object(
    'profile', (select jsonb_build_object('display_name',m.display_name,'bio',m.bio,'subjects',m.subjects,
                 'consent_at',m.publication_consent_at,'approved_at',m.approved_at)
                from public.nexum_mentor_profiles m where m.mentor_id=me)
  );
end;
$$;

create or replace function public.nexum_mentor_profile_submit(
  p_name text, p_bio text, p_subjects text[], p_consent boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); stamp timestamptz := clock_timestamp();
begin
  if me is null or not exists (select 1 from auth.users where id=me and email_confirmed_at is not null) then
    raise exception 'Conta confirmada obrigatória.' using errcode='42501';
  end if;
  if p_consent is distinct from true then raise exception 'Autorize a publicação para continuar.'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 80
     or p_bio is null or char_length(trim(p_bio)) not between 10 and 600
     or p_subjects is null or cardinality(p_subjects) not between 1 and 8
     or array_position(p_subjects,null) is not null
     or not (p_subjects <@ array['Matemática','Física','Química','Biologia','Redação','Português',
       'História','Programação','Inglês','Espanhol','Filosofia','Sociologia','Geografia','Artes']::text[])
     or cardinality(p_subjects) <> (select count(distinct subject) from unnest(p_subjects) as t(subject)) then
    raise exception 'Confira o nome, a bio e as matérias.';
  end if;
  insert into public.nexum_mentor_profiles(mentor_id,display_name,bio,subjects,publication_consent_at,approved_at)
  values(me,trim(p_name),trim(p_bio),p_subjects,stamp,stamp)
  on conflict(mentor_id) do update set display_name=excluded.display_name, bio=excluded.bio,
    subjects=excluded.subjects, photo_path=null,
    publication_consent_at=excluded.publication_consent_at, approved_at=excluded.approved_at
  where public.nexum_mentor_profiles.approved_at is null;
  if not found then raise exception 'Retire o perfil antes de editar.'; end if;
end;
$$;

create or replace function public.nexum_mentor_profile_withdraw()
returns void language plpgsql security definer set search_path = '' as $$
declare profile uuid;
begin
  update public.nexum_mentor_profiles set approved_at=null,publication_consent_at=null
  where mentor_id=auth.uid() and publication_consent_at is not null returning id into profile;
  if profile is not null then
    update public.nexum_mentor_slots set retired_at=clock_timestamp()
    where mentor_profile_id=profile and retired_at is null and starts_at>now();
  end if;
end;
$$;

revoke all on function public.nexum_mentor_profile_portal(),
  public.nexum_mentor_profile_submit(text,text,text[],boolean),
  public.nexum_mentor_profile_withdraw() from public, anon, authenticated;
grant execute on function public.nexum_mentor_profile_portal(),
  public.nexum_mentor_profile_submit(text,text,text[],boolean),
  public.nexum_mentor_profile_withdraw() to authenticated;

commit;
