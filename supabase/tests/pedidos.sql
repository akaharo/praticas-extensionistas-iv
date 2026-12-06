-- Executar na base local após aplicar a migração. A transação desfaz os dados do teste.
begin;

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-000000000001', 'morador@example.test'),
  ('10000000-0000-0000-0000-000000000002', 'voluntario@example.test'),
  ('10000000-0000-0000-0000-000000000003', 'terceiro@example.test'),
  ('10000000-0000-0000-0000-000000000004', 'moderador@example.test');

insert into conserta.moderators (user_id) values ('10000000-0000-0000-0000-000000000004');

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';

select set_config('test.request_id', public.create_request(
  'Cadeira com pé solto', 'Móveis', 'Centro', 'Uma das pernas está solta.', 'contato de teste'
)::text, true);

do $$
begin
  begin
    perform public.transition_request(current_setting('test.request_id')::uuid, 'accept');
    raise exception 'O morador conseguiu aceitar o próprio pedido';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role anon;
reset request.jwt.claim.sub;

do $$
declare
  pedido uuid := current_setting('test.request_id')::uuid;
begin
  if not exists(select 1 from public.list_requests() where id = pedido) then
    raise exception 'O pedido sumiu da lista pública';
  end if;
  if (select to_jsonb(r) from public.list_requests() r where id = pedido) ? 'contact' then
    raise exception 'A lista pública expôs o contato';
  end if;
  begin
    perform public.my_requests();
    raise exception 'A conta anônima conseguiu abrir a lista privada';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_request('Cadeira', 'Móveis', 'Centro', 'Uma das pernas está solta.');
    raise exception 'A conta anônima conseguiu abrir pedido';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000002';

do $$
declare
  pedido uuid := current_setting('test.request_id')::uuid;
begin
  perform public.transition_request(pedido, 'accept');
  perform public.transition_request(pedido, 'schedule', 'Centro comunitário', now() + interval '2 days');
  if not exists (select 1 from public.my_requests() where id = pedido and status = 'combinado'
    and contact = 'contato de teste' and place = 'Centro comunitário')
  then
    raise exception 'O voluntário não vê os dados do encontro';
  end if;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000003';

do $$
declare
  pedido uuid := current_setting('test.request_id')::uuid;
begin
  if exists(select 1 from public.my_requests() where id = pedido) then
    raise exception 'Um terceiro acessou o pedido privado';
  end if;
  begin
    perform public.transition_request(pedido, 'accept');
    raise exception 'Dois voluntários aceitaram o mesmo pedido';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.transition_request(pedido, 'complete');
    raise exception 'Um terceiro concluiu o pedido';
  exception when insufficient_privilege then null;
  end;
  perform public.report_request(pedido, 'Motivo de teste');
  begin
    perform public.report_request(pedido, 'Motivo de teste');
    raise exception 'Foram gravadas denúncias duplicadas';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.list_reports();
    raise exception 'Um usuário comum consultou as denúncias';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
select public.transition_request(current_setting('test.request_id')::uuid, 'complete');

set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000004';

do $$
declare
  pedido uuid := current_setting('test.request_id')::uuid;
begin
  if not exists(select 1 from public.list_reports() where id = pedido) then
    raise exception 'A denúncia não chegou à moderação';
  end if;
  perform public.moderate_request(pedido, true);
  if exists(select 1 from public.list_requests() where id = pedido) then
    raise exception 'Pedido ocultado ainda aparece na lista pública';
  end if;
end;
$$;

rollback;
