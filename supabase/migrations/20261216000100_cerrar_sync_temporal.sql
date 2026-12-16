-- Paso 2: cierra la sincronización vieja. Las versiones anteriores a la 2.1.7 dejan de poder sincronizar.
-- Aplicar cuando la 2.1.7 esté publicada.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'limpiar-sync-temporal') then
    perform cron.unschedule('limpiar-sync-temporal');
  end if;
end
$$;

drop table if exists public.sync_temporal;
