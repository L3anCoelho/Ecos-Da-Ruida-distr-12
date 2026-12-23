-- Banco do modo online no Supabase (Postgres) — migração "jogo_zumbi_schema".
-- Já aplicada no projeto "L3anCoelho's Project". Para recriar em outro
-- projeto, rode este arquivo no SQL Editor do Supabase.
--
-- Tabelas no schema "jogo", que não fica exposto pela API: RLS ligado e
-- nenhum acesso para anon/authenticated. O servidor do jogo usa a chave
-- publicável e só consegue chamar as funções public.jogo_* abaixo. Depois do
-- login, cada operação exige o token de sessão (aleatório; no banco fica só o hash).

create schema if not exists jogo;
revoke all on schema jogo from public, anon, authenticated;

create table jogo.players (
  id            bigint generated always as identity primary key,
  username      text not null,
  password_hash text not null,           -- bcrypt (pgcrypto)
  color         integer not null default 0,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index players_username_lower_key on jogo.players (lower(username));

create table jogo.player_state (
  player_id  bigint primary key references jogo.players(id) on delete cascade,
  world_id   text not null,
  x          double precision not null,
  y          double precision not null,
  dir        integer not null default 0,
  health     real not null default 100,   -- próximas fases
  hunger     real not null default 0,
  thirst     real not null default 0,
  stamina    real not null default 100,
  inventory  jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table jogo.chat_messages (
  id         bigint generated always as identity primary key,
  player_id  bigint references jogo.players(id) on delete set null,
  username   text not null,
  channel    text not null default 'global',
  body       text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index chat_messages_channel_id_idx on jogo.chat_messages (channel, id desc);

create table jogo.sessions (
  id         bigint generated always as identity primary key,
  player_id  bigint not null references jogo.players(id) on delete cascade,
  token_hash text not null unique,
  started_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  ended_at   timestamptz
);
create index sessions_player_idx on jogo.sessions (player_id);

create table jogo.world_state (            -- estado compartilhado do mundo (portas, saques...)
  world_id   text not null,
  key        text not null,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (world_id, key)
);

alter table jogo.players enable row level security;
alter table jogo.player_state enable row level security;
alter table jogo.chat_messages enable row level security;
alter table jogo.sessions enable row level security;
alter table jogo.world_state enable row level security;
revoke all on all tables in schema jogo from public, anon, authenticated;

create function jogo.session_player(p_token text) returns bigint
language sql stable security definer set search_path = '' as $$
  select s.player_id from jogo.sessions s
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and s.ended_at is null
$$;
revoke all on function jogo.session_player(text) from public, anon, authenticated;

create function public.jogo_login(p_username text, p_password text, p_world text, p_color_count integer default 8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_player jogo.players;
  v_created boolean := false;
  v_token text;
  v_state jogo.player_state;
  v_chat jsonb;
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9_À-ÿ-]{3,16}$' then
    return jsonb_build_object('ok', false, 'error', 'Apelido inválido: use 3 a 16 letras, números, _ ou -.');
  end if;
  if p_password is null or char_length(p_password) < 4 or char_length(p_password) > 64 then
    return jsonb_build_object('ok', false, 'error', 'A senha precisa ter entre 4 e 64 caracteres.');
  end if;
  select * into v_player from jogo.players where lower(username) = lower(p_username);
  if found then
    if v_player.password_hash <> extensions.crypt(p_password, v_player.password_hash) then
      return jsonb_build_object('ok', false, 'error', 'Senha incorreta para este apelido.');
    end if;
  else
    insert into jogo.players (username, password_hash, color)
    values (p_username, extensions.crypt(p_password, extensions.gen_salt('bf', 8)),
            (select count(*) from jogo.players) % greatest(p_color_count, 1))
    returning * into v_player;
    v_created := true;
  end if;
  update jogo.players set last_login_at = now() where id = v_player.id;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into jogo.sessions (player_id, token_hash) values (v_player.id, encode(extensions.digest(v_token, 'sha256'), 'hex'));
  select * into v_state from jogo.player_state where player_id = v_player.id and world_id = p_world;
  select coalesce(jsonb_agg(m order by m.id), '[]'::jsonb) into v_chat from (
    select id, username as name, body as text, created_at as at
    from jogo.chat_messages where channel = 'global' order by id desc limit 40) m;
  return jsonb_build_object(
    'ok', true, 'created', v_created, 'token', v_token, 'chat', v_chat,
    'player', jsonb_build_object('id', v_player.id, 'username', v_player.username, 'color', v_player.color),
    'state', case when v_state.player_id is null then null
                  else jsonb_build_object('x', v_state.x, 'y', v_state.y, 'dir', v_state.dir) end);
end $$;

create function public.jogo_save_state(p_token text, p_world text, p_x double precision, p_y double precision, p_dir integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id bigint := jogo.session_player(p_token);
begin
  if v_id is null or p_x is null or p_y is null or abs(p_x) > 1e6 or abs(p_y) > 1e6 then return false; end if;
  insert into jogo.player_state (player_id, world_id, x, y, dir, updated_at)
  values (v_id, left(p_world, 64), p_x, p_y, coalesce(p_dir, 0) & 7, now())
  on conflict (player_id) do update set world_id = excluded.world_id, x = excluded.x, y = excluded.y, dir = excluded.dir, updated_at = now();
  update jogo.sessions set last_seen = now() where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  return true;
end $$;

create function public.jogo_add_chat(p_token text, p_body text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint := jogo.session_player(p_token);
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '[[:cntrl:]]', '', 'g'));
begin
  if v_id is null or char_length(v_body) = 0 then return false; end if;
  insert into jogo.chat_messages (player_id, username, body)
  select v_id, p.username, left(v_body, 200) from jogo.players p where p.id = v_id;
  return true;
end $$;

create function public.jogo_end_session(p_token text)
returns boolean language sql security definer set search_path = '' as $$
  update jogo.sessions set ended_at = now()
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and ended_at is null
  returning true
$$;

revoke all on function public.jogo_login(text, text, text, integer) from public;
revoke all on function public.jogo_save_state(text, text, double precision, double precision, integer) from public;
revoke all on function public.jogo_add_chat(text, text) from public;
revoke all on function public.jogo_end_session(text) from public;
grant execute on function public.jogo_login(text, text, text, integer) to anon, authenticated;
grant execute on function public.jogo_save_state(text, text, double precision, double precision, integer) to anon, authenticated;
grant execute on function public.jogo_add_chat(text, text) to anon, authenticated;
grant execute on function public.jogo_end_session(text) to anon, authenticated;
