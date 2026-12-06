begin;

create schema conserta;
revoke all on schema conserta from public, anon, authenticated;

create table conserta.requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade not null,
  volunteer_id uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 3 and 80),
  category text not null check (category in ('Eletroportáteis', 'Móveis', 'Roupas', 'Bicicletas', 'Outros')),
  district text not null check (char_length(district) between 2 and 60),
  description text not null check (char_length(description) between 10 and 500),
  contact text check (char_length(contact) <= 120),
  status text not null default 'aberto' check (status in ('aberto', 'aceito', 'combinado', 'concluido', 'cancelado')),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  check (volunteer_id is distinct from owner_id)
);

create table conserta.meetings (
  request_id uuid primary key references conserta.requests(id) on delete cascade,
  place text not null check (char_length(place) between 5 and 160),
  scheduled_at timestamptz not null
);

create table conserta.reports (
  request_id uuid references conserta.requests(id) on delete cascade,
  reporter_id uuid references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 5 and 250),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (request_id, reporter_id)
);

create table conserta.moderators (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table conserta.requests enable row level security;
alter table conserta.meetings enable row level security;
alter table conserta.reports enable row level security;
alter table conserta.moderators enable row level security;
revoke all on all tables in schema conserta from public, anon, authenticated;

create index requests_public_created on conserta.requests (created_at desc, id) where hidden_at is null;
create index requests_owner on conserta.requests (owner_id);
create index requests_volunteer on conserta.requests (volunteer_id);

create function conserta.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise insufficient_privilege using message = 'Sessão exigida.';
  end if;
  return caller;
end;
$$;

create function public.list_requests()
returns table (id uuid, title text, category text, district text, description text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.category, r.district, r.description, r.status, r.created_at
  from conserta.requests r where r.hidden_at is null
  order by r.created_at desc, r.id
  limit 100;
$$;

create function public.my_requests()
returns table (
  id uuid, title text, category text, district text, description text, status text,
  created_at timestamptz, relationship text, contact text, place text, scheduled_at timestamptz,
  can_schedule boolean
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title, r.category, r.district, r.description, r.status, r.created_at,
    case when r.owner_id = auth.uid() then 'morador' else 'voluntario' end,
    r.contact, m.place, m.scheduled_at,
    r.volunteer_id = auth.uid()
  from conserta.requests r
  left join conserta.meetings m on m.request_id = r.id
  where r.hidden_at is null and auth.uid() in (r.owner_id, r.volunteer_id)
  order by r.created_at desc, r.id
  limit 100;
$$;

create function public.create_request(
  p_title text, p_category text, p_district text, p_description text, p_contact text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into conserta.requests (owner_id, title, category, district, description, contact)
  values (conserta.require_user(), btrim(p_title), p_category, btrim(p_district),
    btrim(p_description), nullif(btrim(p_contact), ''))
  returning id into new_id;
  return new_id;
end;
$$;

create function public.transition_request(
  p_id uuid, p_action text, p_place text default null, p_scheduled_at timestamptz default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := conserta.require_user();
  current_request conserta.requests%rowtype;
  next_status text;
begin
  select * into current_request from conserta.requests
    where id = p_id and hidden_at is null for update;
  if not found then
    raise no_data_found using message = 'Pedido indisponível.';
  end if;

  case p_action
    when 'accept' then
      if caller = current_request.owner_id then
        raise insufficient_privilege using message = 'Você só pode aceitar pedidos de outros moradores.';
      end if;
      if current_request.status <> 'aberto' then
        raise sqlstate 'PT409' using message = 'Este pedido já recebeu outra atualização.';
      end if;
      update conserta.requests set volunteer_id = caller where id = p_id;
      next_status := 'aceito';
    when 'schedule' then
      if caller is distinct from current_request.volunteer_id then
        raise insufficient_privilege using message = 'Somente o voluntário pode combinar o encontro.';
      end if;
      if current_request.status not in ('aceito', 'combinado') then
        raise sqlstate 'PT409' using message = 'A situação atual não permite agendar.';
      end if;
      if p_place is null or char_length(btrim(p_place)) not between 5 and 160
        or p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at <= now()
      then
        raise invalid_parameter_value using message = 'Informe um local público e um horário futuro.';
      end if;
      insert into conserta.meetings (request_id, place, scheduled_at)
        values (p_id, btrim(p_place), p_scheduled_at)
        on conflict (request_id) do update set place = excluded.place, scheduled_at = excluded.scheduled_at;
      next_status := 'combinado';
    when 'complete', 'cancel' then
      if p_action = 'complete' then
        if caller <> current_request.owner_id and caller is distinct from current_request.volunteer_id then
          raise insufficient_privilege using message = 'Somente os participantes podem concluir o pedido.';
        end if;
        if current_request.status <> 'combinado' then
          raise sqlstate 'PT409' using message = 'Combine um encontro antes de concluir.';
        end if;
        next_status := 'concluido';
      else
        if caller <> current_request.owner_id then
          raise insufficient_privilege using message = 'Somente o morador pode cancelar o pedido.';
        end if;
        if current_request.status not in ('aberto', 'aceito', 'combinado') then
          raise sqlstate 'PT409' using message = 'O pedido já foi encerrado.';
        end if;
        next_status := 'cancelado';
      end if;
    else
      raise invalid_parameter_value using message = 'Ação desconhecida.';
  end case;

  update conserta.requests set status = next_status where id = p_id;
end;
$$;

create function public.report_request(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := conserta.require_user();
begin
  perform 1 from conserta.requests where id = p_id and hidden_at is null for update;
  if not found then
    raise no_data_found using message = 'Pedido indisponível.';
  end if;

  insert into conserta.reports (request_id, reporter_id, reason)
    values (p_id, caller, btrim(p_reason))
    on conflict (request_id, reporter_id) do nothing;
  if not found then
    raise sqlstate 'PT409' using message = 'Você já denunciou este pedido.';
  end if;
end;
$$;

create function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from conserta.moderators where user_id = auth.uid());
$$;

create function public.list_reports()
returns table (id uuid, title text, district text, description text, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise insufficient_privilege using message = 'Acesso restrito à moderação.';
  end if;
  return query
    select r.id, r.title, r.district, r.description,
      string_agg(q.reason, E'\n' order by q.created_at)
    from conserta.reports q
    join conserta.requests r on r.id = q.request_id
    where q.resolved_at is null and r.hidden_at is null
    group by r.id
    order by min(q.created_at), r.id
    limit 100;
end;
$$;

create function public.moderate_request(p_id uuid, p_hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise insufficient_privilege using message = 'Acesso restrito à moderação.';
  end if;
  perform 1 from conserta.requests where id = p_id and hidden_at is null for update;
  if not found then
    raise no_data_found using message = 'Pedido indisponível.';
  end if;
  update conserta.reports set resolved_at = now() where request_id = p_id and resolved_at is null;
  if not found then
    raise sqlstate 'PT409' using message = 'A denúncia já foi analisada.';
  end if;
  if p_hide is true then
    update conserta.requests set hidden_at = now() where id = p_id;
  end if;
end;
$$;

revoke execute on function public.list_requests(), public.my_requests(),
  public.create_request(text,text,text,text,text), public.transition_request(uuid,text,text,timestamptz),
  public.report_request(uuid,text), public.is_moderator(), public.list_reports(), public.moderate_request(uuid,boolean)
  from public, anon, authenticated;

grant execute on function public.list_requests() to anon, authenticated;
grant execute on function public.my_requests(), public.create_request(text,text,text,text,text),
  public.transition_request(uuid,text,text,timestamptz), public.report_request(uuid,text),
  public.is_moderator(), public.list_reports(), public.moderate_request(uuid,boolean)
  to authenticated;

commit;
