-- Paso 1 (no afecta a las versiones publicadas): sincronización cerrada.
-- La tabla no se puede leer ni listar desde la app; solo se entra por tres funciones que piden el código exacto.

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table if not exists privado.sync_sesiones (
  codigo text primary key,
  datos text not null,
  expira_en timestamptz not null
);
alter table privado.sync_sesiones enable row level security;
revoke all on privado.sync_sesiones from public, anon, authenticated;
create index if not exists sync_sesiones_expira_en_idx on privado.sync_sesiones (expira_en);

-- El servidor elige el código (32 símbolos sin I, O, 0 ni 1: 40 bits) y el vencimiento.
create or replace function public.sync_crear(p_datos text)
returns table (codigo text, expira_en timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_codigo text;
  v_expira timestamptz := now() + interval '10 minutes';
  v_pos int;
begin
  if p_datos is null or left(p_datos, 3) <> 'E2:' then
    raise exception 'formato_invalido';
  end if;
  if length(p_datos) > 2000000 then
    raise exception 'datos_demasiado_grandes';
  end if;
  delete from privado.sync_sesiones s where s.expira_en < now();
  -- Tope para que nadie pueda llenar la base.
  if (select count(*) from privado.sync_sesiones) >= 200 then
    raise exception 'servidor_ocupado';
  end if;
  for intento in 1..5 loop
    v_bytes := uuid_send(gen_random_uuid());
    v_codigo := '';
    -- Los bytes 6 a 9 de un UUID no son del todo aleatorios: no se usan.
    foreach v_pos in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
      v_codigo := v_codigo || substr(v_alfabeto, (get_byte(v_bytes, v_pos) & 31) + 1, 1);
    end loop;
    insert into privado.sync_sesiones as s (codigo, datos, expira_en)
      values (v_codigo, p_datos, v_expira) on conflict do nothing;
    if found then
      return query select v_codigo, v_expira;
      return;
    end if;
  end loop;
  raise exception 'sin_codigo_libre';
end
$$;

create or replace function public.sync_leer(p_codigo text)
returns text
language sql stable security definer set search_path = ''
as $$
  select s.datos from privado.sync_sesiones s where s.codigo = p_codigo and s.expira_en > now()
$$;

create or replace function public.sync_borrar(p_codigo text)
returns void
language sql security definer set search_path = ''
as $$
  delete from privado.sync_sesiones s where s.codigo = p_codigo
$$;

revoke all on function public.sync_crear(text), public.sync_leer(text), public.sync_borrar(text) from public;
grant execute on function public.sync_crear(text), public.sync_leer(text), public.sync_borrar(text) to anon, authenticated;

-- Limpieza de vencidas, cada minuto.
select cron.schedule(
  'limpiar-sync-sesiones',
  '* * * * *',
  $$delete from privado.sync_sesiones where expira_en < now()$$
);
