-- Mini Discord - Supabase PostgreSQL Şeması
-- Kullanım: Supabase Dashboard -> SQL Editor -> New query -> bu dosyanın tamamını yapıştırıp "Run" deyin.

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4F6BF6',
  bio TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.servers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon_text TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4F6BF6',
  owner_id TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  member_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.channels (
  id TEXT PRIMARY KEY,
  server_id TEXT REFERENCES public.servers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('text', 'voice', 'dm')),
  member_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_color TEXT NOT NULL DEFAULT '#4F6BF6',
  content TEXT NOT NULL DEFAULT '',
  attachment JSONB,
  reply_to_id TEXT,
  reply_preview JSONB,
  reactions JSONB NOT NULL DEFAULT '[]'::jsonb,
  edited_at TIMESTAMPTZ,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performans indeksleri
CREATE INDEX IF NOT EXISTS idx_users_username ON public.users(username);
CREATE INDEX IF NOT EXISTS idx_servers_invite_code ON public.servers(invite_code);
CREATE INDEX IF NOT EXISTS idx_channels_server_id ON public.channels(server_id);
CREATE INDEX IF NOT EXISTS idx_messages_channel_created ON public.messages(channel_id, created_at);

-- Güvenlik: RLS açık tutulur; tüm erişim sunucu tarafında SUPABASE_SERVICE_ROLE_KEY üzerinden yapılır.
-- Böylece istemciler şifre özetlerini (password_hash) veya özel mesajları doğrudan okuyamaz.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Başlangıç (varsayılan) sunucu ve kanallar
INSERT INTO public.servers (id, name, icon_text, color, owner_id, invite_code, member_ids)
VALUES ('srv-genel-merkez', 'Genel Merkez', 'GM', '#4F6BF6', 'system', 'MERKEZ1', '{}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.channels (id, server_id, name, topic, type, member_ids)
VALUES
  ('chn-genel', 'srv-genel-merkez', 'genel', 'Günlük sohbet, sorular ve hızlı paylaşımlar için ana kanal.', 'text', '{}'),
  ('chn-duyurular', 'srv-genel-merkez', 'duyurular', 'Önemli güncellemeler ve topluluk notları.', 'text', '{}'),
  ('chn-oyun-sohbet', 'srv-genel-merkez', 'oyun-ve-sohbet', 'Oyun arkadaşları, müzik ve serbest muhabbet.', 'text', '{}'),
  ('chn-sesli-lobi', 'srv-genel-merkez', 'Sesli Lobi', 'Anlık sesli sohbet ve ekran paylaşım odası.', 'voice', '{}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.messages (id, channel_id, author_id, author_name, author_color, content, is_system)
VALUES
  (
    'msg-welcome-1',
    'chn-genel',
    'system',
    'Mini Discord',
    '#4F6BF6',
    'Hoş geldin! Mesaj gönderebilir, dosya yükleyebilir, emoji tepkisi bırakabilir, sesli odada ekran paylaşabilir veya sol menüden yeni sunucu ve kanallar oluşturabilirsin.',
    TRUE
  ),
  (
    'msg-welcome-2',
    'chn-duyurular',
    'system',
    'Mini Discord',
    '#4F6BF6',
    'Bu sunucuya arkadaşlarını davet etmek için üst çubuktaki davet kodu düğmesini kullanabilirsin: MERKEZ1',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;
