
-- ===== telegram_links: one Telegram account per user =====
create table public.telegram_links (
  user_id uuid primary key,
  telegram_user_id bigint not null unique,
  telegram_chat_id bigint not null,
  telegram_username text,
  default_account_type account_type not null default 'demo',
  created_at timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
create policy "tg_links select own or admin" on public.telegram_links
  for select using (auth.uid() = user_id or has_role(auth.uid(), 'admin'::app_role));
create policy "tg_links delete own" on public.telegram_links
  for delete using (auth.uid() = user_id);

-- ===== telegram_link_codes: 6-digit confirmation codes =====
create table public.telegram_link_codes (
  code text primary key,
  telegram_user_id bigint not null,
  telegram_chat_id bigint not null,
  telegram_username text,
  consumed_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
alter table public.telegram_link_codes enable row level security;
-- (no public select; users hit a server function that validates by code)

-- ===== bot polling state =====
create table public.telegram_bot_state (
  id int primary key check (id = 1),
  update_offset bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.telegram_bot_state (id, update_offset) values (1, 0);
alter table public.telegram_bot_state enable row level security;

-- ===== telegram_messages: incoming updates audit =====
create table public.telegram_messages (
  update_id bigint primary key,
  telegram_user_id bigint,
  chat_id bigint,
  text text,
  raw_update jsonb not null,
  created_at timestamptz not null default now()
);
create index idx_tg_messages_chat on public.telegram_messages(chat_id);
alter table public.telegram_messages enable row level security;
