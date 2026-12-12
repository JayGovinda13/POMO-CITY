-- Notificações no celular com o app fechado (Web Push).
-- O navegador registra uma assinatura de push; o jogo agenda um aviso para o fim do foco ou da
-- pausa (um aviso pendente por jogador: agendar de novo substitui o anterior). Um job do pg_cron
-- chama a rota /api/push/dispatch a cada 30 s, que envia os avisos vencidos.
-- Só o servidor (chave secreta) lê e grava estas tabelas.

create table public.push_subscriptions (
  endpoint    text primary key,
  player_id   uuid        not null references auth.users (id) on delete cascade,
  p256dh      text        not null,
  auth        text        not null,
  created_at  timestamptz not null default now()
);

create index push_subscriptions_player_idx on public.push_subscriptions (player_id);

create table public.push_jobs (
  player_id  uuid primary key references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('focus', 'break')),
  fire_at    timestamptz not null
);

create index push_jobs_fire_at_idx on public.push_jobs (fire_at);

alter table public.push_subscriptions enable row level security;
alter table public.push_jobs enable row level security;
-- Sem políticas: anon e authenticated não acessam; só a service role (servidor).
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_jobs from anon, authenticated;

-- Disparo: a cada 30 s, se houver aviso vencido, chama a rota de envio.
-- A URL e o segredo ficam no Vault (veja o README):
--   select vault.create_secret('https://SEU-DOMINIO/api/push/dispatch', 'push_dispatch_url');
--   select vault.create_secret('o mesmo valor de PUSH_CRON_SECRET', 'push_dispatch_secret');
-- Sem os segredos, o job não faz nada.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'pomo-push-dispatch',
  '30 seconds',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_url' limit 1),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
  where exists (select 1 from public.push_jobs where fire_at <= now())
    and exists (select 1 from vault.decrypted_secrets where name = 'push_dispatch_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'push_dispatch_secret');
  $job$
);
