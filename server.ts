import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Readable } from 'stream';
import multer from 'multer';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { GameLobbyManager, GameScoreStore } from './server/gameManager';
import type { GameId } from './src/lib/gameTypes';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral fallback strictly in memory when JWT_SECRET is unset (configure JWT_SECRET in production)
const JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0
  ? process.env.JWT_SECRET.trim()
  : crypto.randomBytes(32).toString('hex');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const supabase: SupabaseClient | null = SUPABASE_CONFIGURED
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

const LIVEKIT_URL = (process.env.LIVEKIT_URL || '').trim();
const LIVEKIT_API_KEY = (process.env.LIVEKIT_API_KEY || '').trim();
const LIVEKIT_API_SECRET = (process.env.LIVEKIT_API_SECRET || '').trim();
const LIVEKIT_CONFIGURED = Boolean(LIVEKIT_URL && LIVEKIT_API_KEY && LIVEKIT_API_SECRET);

const DEFAULT_STUN_SERVERS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun2.l.google.com:19302',
  'stun:global.stun.twilio.com:3478',
];

function getIceServersConfig(): { iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>; turnConfigured: boolean } {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: DEFAULT_STUN_SERVERS },
  ];

  const rawTurnUrls = (process.env.TURN_URLS || process.env.TURN_URL || '').trim();
  const turnUsername = (process.env.TURN_USERNAME || '').trim();
  const turnCredential = (process.env.TURN_CREDENTIAL || '').trim();
  let turnConfigured = false;

  if (rawTurnUrls) {
    const urls = rawTurnUrls
      .split(',')
      .map((u) => u.trim())
      .filter((u) => /^turns?:\/\//i.test(u) || /^turns?:/i.test(u));
    if (urls.length > 0) {
      const entry: { urls: string[]; username?: string; credential?: string } = { urls };
      if (turnUsername) entry.username = turnUsername;
      if (turnCredential) entry.credential = turnCredential;
      iceServers.push(entry);
      turnConfigured = true;
    }
  }

  return { iceServers, turnConfigured };
}

const VOICE_RECONNECT_GRACE_MS = 25_000;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'db.json');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Types & Persistence
// ---------------------------------------------------------------------------

interface DbUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  color: string;
  bio: string;
  statusText: string;
  createdAt: string;
}

interface DbServer {
  id: string;
  name: string;
  iconText: string;
  color: string;
  ownerId: string;
  inviteCode: string;
  memberIds: string[];
  createdAt: string;
}

interface DbChannel {
  id: string;
  serverId: string | null;
  name: string;
  topic: string;
  type: 'text' | 'voice' | 'dm';
  memberIds?: string[];
  createdAt: string;
}

interface DbAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
  isImage: boolean;
}

interface DbReaction {
  emoji: string;
  userIds: string[];
}

interface DbMessage {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  content: string;
  attachment: DbAttachment | null;
  replyToId: string | null;
  replyPreview: { authorName: string; content: string } | null;
  reactions: DbReaction[];
  editedAt: string | null;
  isSystem?: boolean;
  createdAt: string;
}

interface Database {
  users: DbUser[];
  servers: DbServer[];
  channels: DbChannel[];
  messages: DbMessage[];
}

const AVATAR_COLORS = [
  '#4F6BF6',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
  '#EF4444',
  '#14B8A6',
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function makeInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function makeInitialDb(): Database {
  const now = new Date().toISOString();
  const defaultServerId = 'srv-genel-merkez';
  const generalChannelId = 'chn-genel';
  const announceChannelId = 'chn-duyurular';
  const casualChannelId = 'chn-oyun-sohbet';
  const voiceChannelId = 'chn-sesli-lobi';

  return {
    users: [],
    servers: [
      {
        id: defaultServerId,
        name: 'Genel Merkez',
        iconText: 'GM',
        color: '#4F6BF6',
        ownerId: 'system',
        inviteCode: 'MERKEZ1',
        memberIds: [],
        createdAt: now,
      },
    ],
    channels: [
      {
        id: generalChannelId,
        serverId: defaultServerId,
        name: 'genel',
        topic: 'Günlük sohbet, sorular ve hızlı paylaşımlar için ana kanal.',
        type: 'text',
        createdAt: now,
      },
      {
        id: announceChannelId,
        serverId: defaultServerId,
        name: 'duyurular',
        topic: 'Önemli güncellemeler ve topluluk notları.',
        type: 'text',
        createdAt: now,
      },
      {
        id: casualChannelId,
        serverId: defaultServerId,
        name: 'oyun-ve-sohbet',
        topic: 'Oyun arkadaşları, müzik ve serbest muhabbet.',
        type: 'text',
        createdAt: now,
      },
      {
        id: voiceChannelId,
        serverId: defaultServerId,
        name: 'Sesli Lobi',
        topic: 'Anlık sesli sohbet odası.',
        type: 'voice',
        createdAt: now,
      },
    ],
    messages: [
      {
        id: 'msg-welcome-1',
        channelId: generalChannelId,
        authorId: 'system',
        authorName: 'Duman',
        authorColor: '#4F6BF6',
        content: 'Hoş geldin! Mesaj gönderebilir, dosya yükleyebilir, emoji tepkisi bırakabilir veya sol menüden yeni sunucu ve kanallar oluşturabilirsin.',
        attachment: null,
        replyToId: null,
        replyPreview: null,
        reactions: [],
        editedAt: null,
        isSystem: true,
        createdAt: now,
      },
      {
        id: 'msg-welcome-2',
        channelId: announceChannelId,
        authorId: 'system',
        authorName: 'Duman',
        authorColor: '#4F6BF6',
        content: 'Bu sunucuya arkadaşlarını davet etmek için üst çubuktaki davet kodu düğmesini kullanabilirsin: MERKEZ1',
        attachment: null,
        replyToId: null,
        replyPreview: null,
        reactions: [],
        editedAt: null,
        isSystem: true,
        createdAt: now,
      },
    ],
  };
}

let db: Database = loadDb();

function loadDb(): Database {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<Database>;
      if (
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.servers) &&
        Array.isArray(parsed.channels) &&
        Array.isArray(parsed.messages)
      ) {
        return parsed as Database;
      }
    }
  } catch (err) {
    console.error('Veritabanı okunamadı, yeni dosya oluşturuluyor:', err);
  }
  const initial = makeInitialDb();
  persistDb(initial);
  return initial;
}

function persistDb(snapshot: Database = db): void {
  if (SUPABASE_CONFIGURED) return;
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

// ---------------------------------------------------------------------------
// Supabase Row Mappers & Persistence Helpers
// ---------------------------------------------------------------------------

interface SupabaseUserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  color: string;
  bio: string | null;
  status_text: string | null;
  created_at: string;
}

interface SupabaseServerRow {
  id: string;
  name: string;
  icon_text: string;
  color: string;
  owner_id: string;
  invite_code: string;
  member_ids: string[] | null;
  created_at: string;
}

interface SupabaseChannelRow {
  id: string;
  server_id: string | null;
  name: string;
  topic: string | null;
  type: 'text' | 'voice' | 'dm';
  member_ids: string[] | null;
  created_at: string;
}

interface SupabaseMessageRow {
  id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  author_color: string;
  content: string | null;
  attachment: DbAttachment | null;
  reply_to_id: string | null;
  reply_preview: { authorName: string; content: string } | null;
  reactions: DbReaction[] | null;
  edited_at: string | null;
  is_system: boolean | null;
  created_at: string;
}

function rowToUser(row: SupabaseUserRow): DbUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    color: row.color,
    bio: row.bio ?? '',
    statusText: row.status_text ?? '',
    createdAt: row.created_at,
  };
}

function userToRow(u: DbUser): SupabaseUserRow {
  return {
    id: u.id,
    username: u.username,
    display_name: u.displayName,
    password_hash: u.passwordHash,
    color: u.color,
    bio: u.bio,
    status_text: u.statusText,
    created_at: u.createdAt,
  };
}

function rowToServer(row: SupabaseServerRow): DbServer {
  return {
    id: row.id,
    name: row.name,
    iconText: row.icon_text,
    color: row.color,
    ownerId: row.owner_id,
    inviteCode: row.invite_code,
    memberIds: Array.isArray(row.member_ids) ? row.member_ids : [],
    createdAt: row.created_at,
  };
}

function serverToRow(s: DbServer): SupabaseServerRow {
  return {
    id: s.id,
    name: s.name,
    icon_text: s.iconText,
    color: s.color,
    owner_id: s.ownerId,
    invite_code: s.inviteCode,
    member_ids: s.memberIds,
    created_at: s.createdAt,
  };
}

function rowToChannel(row: SupabaseChannelRow): DbChannel {
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    topic: row.topic ?? '',
    type: row.type,
    memberIds: Array.isArray(row.member_ids) ? row.member_ids : [],
    createdAt: row.created_at,
  };
}

function channelToRow(c: DbChannel): SupabaseChannelRow {
  return {
    id: c.id,
    server_id: c.serverId,
    name: c.name,
    topic: c.topic,
    type: c.type,
    member_ids: c.memberIds ?? [],
    created_at: c.createdAt,
  };
}

function rowToMessage(row: SupabaseMessageRow): DbMessage {
  return {
    id: row.id,
    channelId: row.channel_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorColor: row.author_color,
    content: row.content ?? '',
    attachment: row.attachment ?? null,
    replyToId: row.reply_to_id ?? null,
    replyPreview: row.reply_preview ?? null,
    reactions: Array.isArray(row.reactions) ? row.reactions : [],
    editedAt: row.edited_at ?? null,
    isSystem: Boolean(row.is_system),
    createdAt: row.created_at,
  };
}

function messageToRow(m: DbMessage): SupabaseMessageRow {
  return {
    id: m.id,
    channel_id: m.channelId,
    author_id: m.authorId,
    author_name: m.authorName,
    author_color: m.authorColor,
    content: m.content,
    attachment: m.attachment,
    reply_to_id: m.replyToId,
    reply_preview: m.replyPreview,
    reactions: m.reactions,
    edited_at: m.editedAt,
    is_system: Boolean(m.isSystem),
    created_at: m.createdAt,
  };
}

function upsertCachedUser(u: DbUser): void {
  const idx = db.users.findIndex((item) => item.id === u.id);
  if (idx === -1) db.users.push(u);
  else db.users[idx] = u;
}

let supabaseReady = false;

async function syncAllFromSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    const [usersRes, serversRes, channelsRes, messagesRes] = await Promise.all([
      supabase.from('users').select('*').order('created_at', { ascending: true }),
      supabase.from('servers').select('*').order('created_at', { ascending: true }),
      supabase.from('channels').select('*').order('created_at', { ascending: true }),
      supabase.from('messages').select('*').order('created_at', { ascending: true }).limit(2000),
    ]);

    if (usersRes.error || serversRes.error || channelsRes.error || messagesRes.error) {
      console.error(
        'Supabase tabloları okunamadı. supabase/schema.sql dosyasını Supabase SQL Editor içinde çalıştırdığınızdan emin olun:',
        usersRes.error || serversRes.error || channelsRes.error || messagesRes.error
      );
      return;
    }

    db = {
      users: (usersRes.data as SupabaseUserRow[]).map(rowToUser),
      servers: (serversRes.data as SupabaseServerRow[]).map(rowToServer),
      channels: (channelsRes.data as SupabaseChannelRow[]).map(rowToChannel),
      messages: (messagesRes.data as SupabaseMessageRow[]).map(rowToMessage),
    };

    // Ensure default server & channels exist even on a freshly migrated empty database
    if (db.servers.length === 0) {
      const seed = makeInitialDb();
      for (const s of seed.servers) {
        await supabase.from('servers').upsert(serverToRow(s), { onConflict: 'id' });
      }
      for (const c of seed.channels) {
        await supabase.from('channels').upsert(channelToRow(c), { onConflict: 'id' });
      }
      for (const m of seed.messages) {
        await supabase.from('messages').upsert(messageToRow(m), { onConflict: 'id' });
      }
      db.servers = seed.servers;
      db.channels = seed.channels;
      db.messages = seed.messages;
    }

    supabaseReady = true;
    console.log(
      `Supabase bağlantısı aktif (${db.users.length} kullanıcı, ${db.servers.length} sunucu, ${db.channels.length} kanal, ${db.messages.length} mesaj).`
    );
  } catch (err) {
    console.error('Supabase başlangıç senkronizasyonu başarısız:', err);
  }
}

async function refreshWorkspaceFromSupabase(): Promise<void> {
  if (!supabase) return;
  const [usersRes, serversRes, channelsRes] = await Promise.all([
    supabase.from('users').select('*').order('created_at', { ascending: true }),
    supabase.from('servers').select('*').order('created_at', { ascending: true }),
    supabase.from('channels').select('*').order('created_at', { ascending: true }),
  ]);
  if (!usersRes.error && usersRes.data) {
    db.users = (usersRes.data as SupabaseUserRow[]).map(rowToUser);
  }
  if (!serversRes.error && serversRes.data) {
    db.servers = (serversRes.data as SupabaseServerRow[]).map(rowToServer);
  }
  if (!channelsRes.error && channelsRes.data) {
    db.channels = (channelsRes.data as SupabaseChannelRow[]).map(rowToChannel);
  }
}

async function supabaseFindUserByUsername(username: string): Promise<DbUser | null> {
  if (!supabase) {
    return db.users.find((u) => u.username === username) ?? null;
  }
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .maybeSingle();
  if (error) {
    console.error('Supabase kullanıcı sorgu hatası:', error.message);
    throw new Error('Veritabanı sorgusu başarısız oldu.');
  }
  if (!data) return null;
  const user = rowToUser(data as SupabaseUserRow);
  upsertCachedUser(user);
  return user;
}

async function supabaseFindUserById(id: string): Promise<DbUser | null> {
  if (!supabase) {
    return db.users.find((u) => u.id === id) ?? null;
  }
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    console.error('Supabase kullanıcı kimlik sorgu hatası:', error.message);
    return db.users.find((u) => u.id === id) ?? null;
  }
  if (!data) return null;
  const user = rowToUser(data as SupabaseUserRow);
  upsertCachedUser(user);
  return user;
}

async function supabaseInsertUser(user: DbUser): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('users').insert(userToRow(user));
  if (error) {
    console.error('Supabase kullanıcı ekleme hatası:', error.message);
    throw error;
  }
}

async function supabaseUpdateUser(user: DbUser): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('users')
    .update({
      display_name: user.displayName,
      bio: user.bio,
      status_text: user.statusText,
      color: user.color,
    })
    .eq('id', user.id);
  if (error) {
    console.error('Supabase kullanıcı güncelleme hatası:', error.message);
    throw error;
  }
}

async function supabaseUpsertServer(server: DbServer): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('servers').upsert(serverToRow(server), { onConflict: 'id' });
  if (error) {
    console.error('Supabase sunucu kayıt hatası:', error.message);
    throw error;
  }
}

async function supabaseInsertChannel(channel: DbChannel): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('channels').upsert(channelToRow(channel), { onConflict: 'id' });
  if (error) {
    console.error('Supabase kanal kayıt hatası:', error.message);
    throw error;
  }
}

async function supabaseUpdateChannel(channel: DbChannel): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('channels')
    .update({ name: channel.name, topic: channel.topic })
    .eq('id', channel.id);
  if (error) {
    console.error('Supabase kanal güncelleme hatası:', error.message);
    throw error;
  }
}

async function supabaseDeleteChannel(channelId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('channels').delete().eq('id', channelId);
  if (error) {
    console.error('Supabase kanal silme hatası:', error.message);
    throw error;
  }
}

async function supabaseDeleteChannelMessages(channelId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('messages').delete().eq('channel_id', channelId);
  if (error) {
    console.error('Supabase kanal mesaj temizleme hatası:', error.message);
  }
}

async function supabaseInsertMessage(msg: DbMessage): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('messages').insert(messageToRow(msg));
  if (error) {
    console.error('Supabase mesaj kayıt hatası:', error.message);
    throw error;
  }
}

async function supabaseUpdateMessage(msg: DbMessage): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('messages')
    .update({ content: msg.content, edited_at: msg.editedAt })
    .eq('id', msg.id);
  if (error) {
    console.error('Supabase mesaj güncelleme hatası:', error.message);
    throw error;
  }
}

async function supabaseDeleteMessage(messageId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('messages').delete().eq('id', messageId);
  if (error) {
    console.error('Supabase mesaj silme hatası:', error.message);
    throw error;
  }
}

async function supabaseUpdateMessageReactions(messageId: string, reactions: DbReaction[]): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('messages')
    .update({ reactions })
    .eq('id', messageId);
  if (error) {
    console.error('Supabase tepki güncelleme hatası:', error.message);
    throw error;
  }
}

async function supabaseLoadChannelMessages(channelId: string, limit: number): Promise<DbMessage[]> {
  if (!supabase) {
    return db.messages.filter((m) => m.channelId === channelId).slice(-limit);
  }
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.error('Supabase mesaj listeleme hatası:', error.message);
    return db.messages.filter((m) => m.channelId === channelId).slice(-limit);
  }
  const rows = (data as SupabaseMessageRow[]).map(rowToMessage).reverse();
  // Merge into local cache for fast reply preview lookups
  for (const m of rows) {
    if (!db.messages.some((existing) => existing.id === m.id)) {
      db.messages.push(m);
    }
  }
  return rows;
}

function sanitizeUser(u: DbUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    color: u.color,
    bio: u.bio,
    statusText: u.statusText,
    createdAt: u.createdAt,
  };
}

function makeServerIconText(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || 'SN';
}

function normalizeChannelName(raw: string, type: 'text' | 'voice'): string {
  const trimmed = raw.trim().slice(0, 40);
  if (type === 'voice') return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9çğıöşü\-_]/gi, '');
}

// ---------------------------------------------------------------------------
// Crypto & Auth Helpers
// ---------------------------------------------------------------------------

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = stored.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    const expected = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err || derived.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  let str = input.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function signJwt(payload: Record<string, unknown>, secret: string, expiresInSeconds = 60 * 60 * 24 * 30): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: nowSec, exp: nowSec + expiresInSeconds };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${header}.${body}`;
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
  return `${data}.${sig}`;
}

function verifyJwt(token: string, secret: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const data = `${header}.${body}`;
    const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(body)) as Record<string, unknown>;
    if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  user?: DbUser;
}

const SESSION_COOKIE_NAME = 'md_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function hasValidCsrfGuard(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'duman' || req.headers['x-requested-with'] === 'mini-discord') return true;
  const origin = req.headers.origin;
  const hostHeader = (typeof req.headers['x-forwarded-host'] === 'string'
    ? req.headers['x-forwarded-host'].split(',')[0].trim()
    : req.headers.host) || '';
  if (origin && hostHeader) {
    try {
      return new URL(origin).host === hostHeader;
    } catch {
      return false;
    }
  }
  return false;
}

async function authenticateTokenAsync(token: string | undefined): Promise<DbUser | null> {
  if (!token) return null;
  const payload = verifyJwt(token, JWT_SECRET);
  if (!payload || typeof payload.sub !== 'string') return null;
  const cached = db.users.find((u) => u.id === payload.sub);
  if (cached) return cached;
  if (supabase) {
    return await supabaseFindUserById(payload.sub);
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const cookieToken = !bearerToken ? parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] : undefined;
  const token = bearerToken ?? cookieToken;

  authenticateTokenAsync(token)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'Oturum geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.' });
        return;
      }

      // Enforce CSRF check on state-changing requests authenticated via cookie
      if (!bearerToken && cookieToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        if (!hasValidCsrfGuard(req)) {
          res.status(403).json({ error: 'Güvenlik doğrulaması başarısız.' });
          return;
        }
      }

      req.user = user;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'Oturum doğrulanamadı. Lütfen tekrar giriş yapın.' });
    });
}

function canAccessChannel(userId: string, channel: DbChannel): boolean {
  if (channel.type === 'dm') {
    return Array.isArray(channel.memberIds) && channel.memberIds.includes(userId);
  }
  if (!channel.serverId) return false;
  const server = db.servers.find((s) => s.id === channel.serverId);
  return Boolean(server && server.memberIds.includes(userId));
}

function getAllowedOrigins(): string[] {
  const list: string[] = [];
  if (process.env.APP_URL) list.push(process.env.APP_URL.replace(/\/$/, ''));
  if (process.env.DOMAIN) list.push(`https://${process.env.DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '')}`);
  return list;
}

// ---------------------------------------------------------------------------
// File Uploads (strict allowlist, no SVG/HTML to avoid stored XSS)
// ---------------------------------------------------------------------------

const ALLOWED_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.pdf', '.txt', '.csv', '.zip',
  '.mp3', '.wav', '.ogg', '.mp4', '.webm',
]);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return cb(new Error('Desteklenmeyen dosya türü. (İzin verilenler: görsel, PDF, TXT, CSV, ZIP, ses, video)'));
    }
    cb(null, true);
  },
});

// ---------------------------------------------------------------------------
// Server Setup
// ---------------------------------------------------------------------------

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));

// Security headers (frame-friendly for AI Studio preview iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const httpServer = http.createServer(app);

const io = new SocketIOServer(httpServer, {
  pingInterval: 25000,
  pingTimeout: 60000,
  cors: {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = getAllowedOrigins();
      if (allowed.includes(origin.replace(/\/$/, ''))) return callback(null, true);
      // Same-origin browser requests inside preview proxies
      try {
        const parsed = new URL(origin);
        if (parsed.hostname.endsWith('.run.app') || parsed.hostname.endsWith('.onrender.com')) {
          return callback(null, true);
        }
        if (!IS_PROD && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
          return callback(null, true);
        }
      } catch {
        return callback(null, false);
      }
      callback(null, false);
    },
    credentials: true,
  },
});

// ---------------------------------------------------------------------------
// Real-Time Presence & Voice Room Tracking
// ---------------------------------------------------------------------------

interface VoiceMemberState {
  socketId: string;
  userId: string;
  displayName: string;
  color: string;
  muted: boolean;
  deafened: boolean;
  screenSharing: boolean;
  screenStreamId?: string | null;
  reconnecting?: boolean;
}

interface ActiveCall {
  callId: string;
  callerUserId: string;
  callerDisplayName: string;
  callerColor: string;
  calleeUserId: string;
  calleeDisplayName: string;
  calleeColor: string;
  channelId: string;
  channelName: string;
  serverId: string | null;
  createdAt: string;
  timeout: NodeJS.Timeout;
}

const onlineUsers = new Map<string, Set<string>>(); // userId -> socketIds
const voiceRooms = new Map<string, Map<string, VoiceMemberState>>(); // channelId -> socketId -> state
const voiceReconnectTimers = new Map<string, NodeJS.Timeout>(); // socketId -> ghost cleanup timer
const activeCalls = new Map<string, ActiveCall>(); // callId -> active call

function emitToUser(targetUserId: string, event: string, payload: unknown): void {
  const sids = onlineUsers.get(targetUserId);
  if (!sids) return;
  for (const sid of sids) {
    io.to(sid).emit(event, payload);
  }
}

function serializeCall(call: ActiveCall) {
  return {
    callId: call.callId,
    callerUserId: call.callerUserId,
    callerDisplayName: call.callerDisplayName,
    callerColor: call.callerColor,
    calleeUserId: call.calleeUserId,
    calleeDisplayName: call.calleeDisplayName,
    calleeColor: call.calleeColor,
    channelId: call.channelId,
    channelName: call.channelName,
    serverId: call.serverId,
    createdAt: call.createdAt,
  };
}

function clearActiveCall(callId: string, reason: 'accepted' | 'rejected' | 'cancelled' | 'timeout'): void {
  const call = activeCalls.get(callId);
  if (!call) return;
  clearTimeout(call.timeout);
  activeCalls.delete(callId);
  const payload = { ...serializeCall(call), reason };
  emitToUser(call.callerUserId, 'call:ended', payload);
  emitToUser(call.calleeUserId, 'call:ended', payload);
}

function getOnlineUserIds(): string[] {
  return Array.from(onlineUsers.keys());
}

function getVoiceRoomsSnapshot(): Record<string, VoiceMemberState[]> {
  const result: Record<string, VoiceMemberState[]> = {};
  for (const [channelId, members] of voiceRooms.entries()) {
    if (members.size > 0) {
      result[channelId] = Array.from(members.values());
    }
  }
  return result;
}

function broadcastPresence(): void {
  io.emit('presence:update', { onlineUserIds: getOnlineUserIds() });
}

function clearVoiceReconnectTimer(socketId: string): void {
  const timer = voiceReconnectTimers.get(socketId);
  if (timer) {
    clearTimeout(timer);
    voiceReconnectTimers.delete(socketId);
  }
}

function clearVoiceChannelMessagesIfEmpty(channelId: string): void {
  const channel = db.channels.find((c) => c.id === channelId && c.type === 'voice');
  if (!channel) return;
  const hadMessages = db.messages.some((m) => m.channelId === channelId);
  db.messages = db.messages.filter((m) => m.channelId !== channelId);
  if (hadMessages) {
    persistDb();
  }
  void supabaseDeleteChannelMessages(channelId).catch(() => undefined);
  if (channel.serverId) {
    io.to(`server:${channel.serverId}`).emit('channel:cleared', { channelId });
  }
  io.to(`channel:${channelId}`).emit('channel:cleared', { channelId });
}

function removeUserStaleEntriesFromAllRooms(
  userId: string,
  keepSocketId?: string,
  rejoiningChannelId?: string
): void {
  for (const [channelId, members] of voiceRooms.entries()) {
    let changed = false;
    for (const [sid, state] of Array.from(members.entries())) {
      if (state.userId === userId && sid !== keepSocketId) {
        clearVoiceReconnectTimer(sid);
        members.delete(sid);
        changed = true;
        io.to(`voice:${channelId}`).emit('voice:peer-left', { socketId: sid });
      }
    }
    if (changed) {
      if (members.size === 0) {
        voiceRooms.delete(channelId);
        if (channelId !== rejoiningChannelId) {
          clearVoiceChannelMessagesIfEmpty(channelId);
        }
      }
      io.emit('voice:update', {
        channelId,
        participants: Array.from(members.values()),
      });
    }
  }
}

function removeSocketFromVoice(socket: Socket, immediate = true, rejoiningChannelId?: string): void {
  clearVoiceReconnectTimer(socket.id);
  for (const [channelId, members] of voiceRooms.entries()) {
    const state = members.get(socket.id);
    if (!state) continue;

    socket.leave(`voice:${channelId}`);

    if (immediate) {
      members.delete(socket.id);
      if (members.size === 0) {
        voiceRooms.delete(channelId);
        if (channelId !== rejoiningChannelId) {
          clearVoiceChannelMessagesIfEmpty(channelId);
        }
      }
      io.emit('voice:update', {
        channelId,
        participants: Array.from(members.values()),
      });
      socket.to(`voice:${channelId}`).emit('voice:peer-left', { socketId: socket.id });
    } else {
      // Brief grace period on unexpected socket drop (e.g., locked phone screen or Wi-Fi flap).
      // Remove ghost entry cleanly if the client does not rejoin within VOICE_RECONNECT_GRACE_MS.
      state.reconnecting = true;
      io.emit('voice:update', {
        channelId,
        participants: Array.from(members.values()),
      });
      const droppedSocketId = socket.id;
      const timer = setTimeout(() => {
        voiceReconnectTimers.delete(droppedSocketId);
        const room = voiceRooms.get(channelId);
        if (!room) return;
        const current = room.get(droppedSocketId);
        if (!current || !current.reconnecting) return;
        room.delete(droppedSocketId);
        if (room.size === 0) {
          voiceRooms.delete(channelId);
          clearVoiceChannelMessagesIfEmpty(channelId);
        }
        io.to(`voice:${channelId}`).emit('voice:peer-left', { socketId: droppedSocketId });
        io.emit('voice:update', {
          channelId,
          participants: Array.from(room.values()),
        });
      }, VOICE_RECONNECT_GRACE_MS);
      voiceReconnectTimers.set(droppedSocketId, timer);
    }
  }
}

io.use((socket, next) => {
  const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;
  const cookieToken = !authToken ? parseCookies(socket.handshake.headers.cookie)[SESSION_COOKIE_NAME] : undefined;
  authenticateTokenAsync(authToken ?? cookieToken)
    .then((user) => {
      if (!user) {
        return next(new Error('Unauthorized'));
      }
      socket.data.userId = user.id;
      next();
    })
    .catch(() => next(new Error('Unauthorized')));
});

io.on('connection', (socket) => {
  const userId = socket.data.userId as string;
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    socket.disconnect(true);
    return;
  }

  let sockets = onlineUsers.get(userId);
  if (!sockets) {
    sockets = new Set();
    onlineUsers.set(userId, sockets);
  }
  sockets.add(socket.id);
  socket.join(`user:${userId}`);

  // Join all user's servers for server-level events
  for (const s of db.servers) {
    if (s.memberIds.includes(userId)) {
      socket.join(`server:${s.id}`);
    }
  }

  broadcastPresence();
  socket.emit('voice:snapshot', { rooms: getVoiceRoomsSnapshot() });
  gameLobbyManager.registerSocket(socket, userId);

  socket.on('channel:join', (channelId: unknown) => {
    if (typeof channelId !== 'string') return;
    const channel = db.channels.find((c) => c.id === channelId);
    if (!channel || !canAccessChannel(userId, channel)) return;
    socket.join(`channel:${channelId}`);
  });

  socket.on('channel:leave', (channelId: unknown) => {
    if (typeof channelId !== 'string') return;
    socket.leave(`channel:${channelId}`);
  });

  socket.on('typing:start', (channelId: unknown) => {
    if (typeof channelId !== 'string') return;
    const channel = db.channels.find((c) => c.id === channelId);
    const currentUser = db.users.find((u) => u.id === userId);
    if (!channel || !currentUser || !canAccessChannel(userId, channel)) return;
    socket.to(`channel:${channelId}`).emit('typing:update', {
      channelId,
      userId,
      displayName: currentUser.displayName,
      isTyping: true,
    });
  });

  socket.on('typing:stop', (channelId: unknown) => {
    if (typeof channelId !== 'string') return;
    const channel = db.channels.find((c) => c.id === channelId);
    const currentUser = db.users.find((u) => u.id === userId);
    if (!channel || !currentUser || !canAccessChannel(userId, channel)) return;
    socket.to(`channel:${channelId}`).emit('typing:update', {
      channelId,
      userId,
      displayName: currentUser.displayName,
      isTyping: false,
    });
  });

  // Built-in WebRTC voice room signaling (works without external LiveKit server)
  socket.on('voice:join', (payload: { channelId?: unknown; muted?: unknown; deafened?: unknown; screenSharing?: unknown; screenStreamId?: unknown }) => {
    const channelId = typeof payload?.channelId === 'string' ? payload.channelId : '';
    const channel = db.channels.find((c) => c.id === channelId && c.type === 'voice');
    const currentUser = db.users.find((u) => u.id === userId);
    if (!channel || !currentUser || !canAccessChannel(userId, channel)) return;

    removeSocketFromVoice(socket, true, channelId);
    removeUserStaleEntriesFromAllRooms(userId, socket.id, channelId);

    let room = voiceRooms.get(channelId);
    if (!room) {
      room = new Map();
      voiceRooms.set(channelId, room);
    }

    const screenSharing = Boolean(payload?.screenSharing);
    const screenStreamId =
      screenSharing && typeof payload?.screenStreamId === 'string'
        ? payload.screenStreamId.slice(0, 128)
        : null;

    const existingPeers = Array.from(room.values()).filter((p) => p.socketId !== socket.id);
    const memberState: VoiceMemberState = {
      socketId: socket.id,
      userId,
      displayName: currentUser.displayName,
      color: currentUser.color,
      muted: Boolean(payload?.muted),
      deafened: Boolean(payload?.deafened),
      screenSharing,
      screenStreamId,
      reconnecting: false,
    };
    room.set(socket.id, memberState);
    socket.join(`voice:${channelId}`);

    socket.emit('voice:peers', { channelId, peers: existingPeers });
    socket.to(`voice:${channelId}`).emit('voice:peer-joined', { channelId, peer: memberState });
    io.emit('voice:update', { channelId, participants: Array.from(room.values()) });
  });

  socket.on('voice:sync-peers', (payload: { channelId?: unknown }) => {
    const channelId = typeof payload?.channelId === 'string' ? payload.channelId : '';
    const room = voiceRooms.get(channelId);
    const state = room?.get(socket.id);
    if (!room || !state) return;
    clearVoiceReconnectTimer(socket.id);
    state.reconnecting = false;
    const existingPeers = Array.from(room.values()).filter((p) => p.socketId !== socket.id);
    socket.emit('voice:peers', { channelId, peers: existingPeers });
  });

  socket.on('voice:leave', () => {
    removeSocketFromVoice(socket, true);
  });

  socket.on('voice:state', (payload: { channelId?: unknown; muted?: unknown; deafened?: unknown; screenSharing?: unknown; screenStreamId?: unknown }) => {
    const channelId = typeof payload?.channelId === 'string' ? payload.channelId : '';
    const room = voiceRooms.get(channelId);
    const state = room?.get(socket.id);
    if (!room || !state) return;
    clearVoiceReconnectTimer(socket.id);
    if (typeof payload?.muted === 'boolean') state.muted = payload.muted;
    if (typeof payload?.deafened === 'boolean') state.deafened = payload.deafened;
    if (typeof payload?.screenSharing === 'boolean') {
      state.screenSharing = payload.screenSharing;
      if (!payload.screenSharing) {
        state.screenStreamId = null;
      }
    }
    if (payload?.screenStreamId === null) {
      state.screenStreamId = null;
    } else if (typeof payload?.screenStreamId === 'string') {
      state.screenStreamId = payload.screenStreamId.slice(0, 128);
    }
    state.reconnecting = false;
    io.emit('voice:update', { channelId, participants: Array.from(room.values()) });
  });

  socket.on('voice:signal', (payload: { channelId?: unknown; targetSocketId?: unknown; signal?: unknown }) => {
    const channelId = typeof payload?.channelId === 'string' ? payload.channelId : '';
    const targetSocketId = typeof payload?.targetSocketId === 'string' ? payload.targetSocketId : '';
    if (!targetSocketId || targetSocketId === socket.id) return;
    const room = voiceRooms.get(channelId);
    if (!room || !room.has(socket.id) || !room.has(targetSocketId)) return;
    const signal = payload?.signal;
    if (!signal || typeof signal !== 'object') return;
    io.to(targetSocketId).emit('voice:signal', {
      channelId,
      fromSocketId: socket.id,
      signal,
    });
  });

  // Real-time call invitations (online users -> bottom-right Accept / Reject notification)
  socket.on('call:invite', (payload: { calleeUserId?: unknown; channelId?: unknown }) => {
    const calleeUserId = typeof payload?.calleeUserId === 'string' ? payload.calleeUserId : '';
    const requestedChannelId = typeof payload?.channelId === 'string' ? payload.channelId : '';
    if (!calleeUserId || calleeUserId === userId) {
      socket.emit('call:error', { message: 'Geçersiz arama hedefi.' });
      return;
    }

    const caller = db.users.find((u) => u.id === userId);
    const callee = db.users.find((u) => u.id === calleeUserId);
    if (!caller || !callee) {
      socket.emit('call:error', { message: 'Kullanıcı bulunamadı.' });
      return;
    }

    if (!onlineUsers.has(calleeUserId)) {
      socket.emit('call:error', { message: `${callee.displayName} şu anda çevrimdışı.` });
      return;
    }

    let channel: DbChannel | undefined;
    if (requestedChannelId) {
      const candidate = db.channels.find((c) => c.id === requestedChannelId && c.type === 'voice');
      if (candidate && canAccessChannel(userId, candidate) && canAccessChannel(calleeUserId, candidate)) {
        channel = candidate;
      }
    }

    if (!channel) {
      // Fall back to any shared server voice channel
      channel = db.channels.find(
        (c) =>
          c.type === 'voice' &&
          canAccessChannel(userId, c) &&
          canAccessChannel(calleeUserId, c)
      );
    }

    if (!channel) {
      socket.emit('call:error', { message: 'Ortak erişilebilir bir ses kanalı bulunamadı.' });
      return;
    }

    // Cancel any previous pending call between the exact same pair
    for (const [existingId, existing] of activeCalls.entries()) {
      if (existing.callerUserId === userId && existing.calleeUserId === calleeUserId) {
        clearActiveCall(existingId, 'cancelled');
      }
    }

    const callId = crypto.randomUUID();
    const timeout = setTimeout(() => {
      clearActiveCall(callId, 'timeout');
    }, 35_000);

    const call: ActiveCall = {
      callId,
      callerUserId: caller.id,
      callerDisplayName: caller.displayName,
      callerColor: caller.color,
      calleeUserId: callee.id,
      calleeDisplayName: callee.displayName,
      calleeColor: callee.color,
      channelId: channel.id,
      channelName: channel.name,
      serverId: channel.serverId,
      createdAt: new Date().toISOString(),
      timeout,
    };

    activeCalls.set(callId, call);
    const data = serializeCall(call);
    emitToUser(callee.id, 'call:incoming', data);
    emitToUser(caller.id, 'call:ringing', data);
  });

  socket.on('call:respond', (payload: { callId?: unknown; accept?: unknown }) => {
    const callId = typeof payload?.callId === 'string' ? payload.callId : '';
    const accept = Boolean(payload?.accept);
    const call = activeCalls.get(callId);
    if (!call || call.calleeUserId !== userId) return;
    clearActiveCall(callId, accept ? 'accepted' : 'rejected');
  });

  socket.on('call:cancel', (payload: { callId?: unknown }) => {
    const callId = typeof payload?.callId === 'string' ? payload.callId : '';
    const call = activeCalls.get(callId);
    if (!call || call.callerUserId !== userId) return;
    clearActiveCall(callId, 'cancelled');
  });

  socket.on('disconnect', () => {
    removeSocketFromVoice(socket, false);
    const userSockets = onlineUsers.get(userId);
    if (userSockets) {
      userSockets.delete(socket.id);
      if (userSockets.size === 0) {
        onlineUsers.delete(userId);
        gameLobbyManager.handleDisconnect(userId);
      }
    }
    broadcastPresence();
  });
});

const gameScoreStore = new GameScoreStore(DATA_DIR);
const gameLobbyManager = new GameLobbyManager(io, gameScoreStore, (uid) => {
  const found = db.users.find((u) => u.id === uid);
  return found ? { id: found.id, displayName: found.displayName, color: found.color } : undefined;
});

// ---------------------------------------------------------------------------
// REST API Routes
// ---------------------------------------------------------------------------

function getValidatedDesktopExeUrl(): string | null {
  const raw = (process.env.DESKTOP_EXE_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') return parsed.toString();
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function findLocalDesktopExe(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'desktop-release', 'Duman-Setup.exe'),
    path.resolve(process.cwd(), 'public', 'downloads', 'Duman-Setup.exe'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size < 100 * 1024) continue;
      const fd = fs.openSync(filePath, 'r');
      const header = Buffer.alloc(2);
      try {
        fs.readSync(fd, header, 0, 2, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (header[0] === 0x4d && header[1] === 0x5a) {
        return filePath;
      }
    } catch {
      continue;
    }
  }
  return null;
}

function parseGitHubReleaseUrl(
  rawUrl: string
):
  | { kind: 'download'; owner: string; repo: string; tag: string; filename: string }
  | { kind: 'latest'; owner: string; repo: string; filename: string }
  | { kind: 'asset'; apiUrl: string; owner: string; repo: string }
  | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname === 'github.com') {
      const latestMatch = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/releases\/latest\/download\/([^/]+)$/);
      if (latestMatch) {
        return {
          kind: 'latest',
          owner: latestMatch[1],
          repo: latestMatch[2],
          filename: decodeURIComponent(latestMatch[3]),
        };
      }
      const m = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^/]+)$/);
      if (!m) return null;
      return {
        kind: 'download',
        owner: m[1],
        repo: m[2],
        tag: decodeURIComponent(m[3]),
        filename: decodeURIComponent(m[4]),
      };
    }
    if (parsed.hostname === 'api.github.com') {
      const am = parsed.pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/releases\/assets\/\d+$/);
      if (am) {
        return { kind: 'asset', apiUrl: parsed.toString(), owner: am[1], repo: am[2] };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function getGitHubRepoFromEnvOrUrl(externalUrl: string | null): { owner: string; repo: string; filename?: string } | null {
  const rawRepo = (process.env.GITHUB_REPO || '').trim();
  if (rawRepo) {
    const m = rawRepo.match(/^([^/\s]+)\/([^/\s]+)$/);
    if (m) return { owner: m[1], repo: m[2] };
  }
  if (!externalUrl) return null;
  const parsed = parseGitHubReleaseUrl(externalUrl);
  if (parsed && (parsed.kind === 'download' || parsed.kind === 'latest')) {
    return { owner: parsed.owner, repo: parsed.repo, filename: parsed.filename };
  }
  if (parsed && parsed.kind === 'asset') {
    return { owner: parsed.owner, repo: parsed.repo };
  }
  return null;
}

function pickBestExeAsset(
  assets: Array<{ name?: string; url?: string; browser_download_url?: string }>,
  preferredFilename?: string
): { name: string; apiUrl: string; browserUrl: string } | null {
  const valid = assets.filter(
    (a): a is { name: string; url: string; browser_download_url: string } =>
      Boolean(a.name && a.name.toLowerCase().endsWith('.exe') && a.url && a.browser_download_url)
  );
  if (valid.length === 0) return null;

  const pick =
    valid.find((a) => a.name === 'Duman-Setup.exe') ||
    (preferredFilename ? valid.find((a) => a.name === preferredFilename) : undefined) ||
    valid.find((a) => /setup/i.test(a.name)) ||
    valid[0];

  return { name: pick.name, apiUrl: pick.url, browserUrl: pick.browser_download_url };
}

function isAllowedGitHubAssetRedirect(location: string): boolean {
  try {
    const parsed = new URL(location);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname.endsWith('.githubusercontent.com') ||
      parsed.hostname === 'github.com' ||
      parsed.hostname.endsWith('.github.com')
    );
  } catch {
    return false;
  }
}

interface CachedGitHubLatestRelease {
  key: string;
  tag: string;
  version: string;
  notes: string;
  assetName: string | null;
  assetApiUrl: string | null;
  assetBrowserUrl: string | null;
  fetchedAt: number;
}

let cachedLatestGitHubRelease: CachedGitHubLatestRelease | null = null;
const GITHUB_RELEASE_CACHE_MS = 60 * 1000;

async function fetchLatestTagViaRedirect(
  owner: string,
  repo: string
): Promise<{ tag: string; version: string } | null> {
  try {
    const res = await fetch(
      `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`,
      {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'duman-server' },
      }
    );
    const location = res.headers.get('location') || '';
    const m = location.match(/\/releases\/tag\/([^/?#]+)/);
    if (!m) return null;
    const tag = decodeURIComponent(m[1]);
    const version = normalizeSemver(tag);
    if (!version) return null;
    return { tag, version };
  } catch {
    return null;
  }
}

async function fetchLatestGitHubRelease(
  owner: string,
  repo: string,
  preferredFilename?: string,
  forceRefresh = false
): Promise<CachedGitHubLatestRelease | null> {
  const key = `${owner}/${repo}`.toLowerCase();
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedLatestGitHubRelease &&
    cachedLatestGitHubRelease.key === key &&
    now - cachedLatestGitHubRelease.fetchedAt < GITHUB_RELEASE_CACHE_MS
  ) {
    return cachedLatestGitHubRelease;
  }

  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  const baseHeaders: Record<string, string> = {
    'User-Agent': 'duman-server',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`;

  const tryApi = async (useToken: boolean) => {
    const headers = useToken && githubToken
      ? { ...baseHeaders, Authorization: `Bearer ${githubToken}` }
      : baseHeaders;
    return await fetch(apiUrl, { headers });
  };

  try {
    let ghRes = await tryApi(Boolean(githubToken));
    // If GITHUB_TOKEN is expired/invalid on a public repo, retry unauthenticated so updates keep working
    if (githubToken && (ghRes.status === 401 || ghRes.status === 403)) {
      console.warn(`GitHub API token yanıtı HTTP ${ghRes.status}; herkese açık erişim deneniyor (${owner}/${repo}).`);
      ghRes = await tryApi(false);
    }

    if (ghRes.ok) {
      const ghData = (await ghRes.json()) as {
        tag_name?: string;
        body?: string;
        assets?: Array<{ name?: string; url?: string; browser_download_url?: string }>;
      };
      const tag = typeof ghData.tag_name === 'string' ? ghData.tag_name.trim() : '';
      const version = tag ? normalizeSemver(tag) : null;
      if (version) {
        const notes = typeof ghData.body === 'string' ? ghData.body.trim().slice(0, 500) : '';
        const bestAsset = Array.isArray(ghData.assets) ? pickBestExeAsset(ghData.assets, preferredFilename) : null;
        const info: CachedGitHubLatestRelease = {
          key,
          tag,
          version,
          notes,
          assetName: bestAsset?.name ?? null,
          assetApiUrl: bestAsset?.apiUrl ?? null,
          assetBrowserUrl: bestAsset?.browserUrl ?? null,
          fetchedAt: now,
        };
        cachedLatestGitHubRelease = info;
        return info;
      }
    } else {
      console.warn(`GitHub releases/latest HTTP ${ghRes.status} (${owner}/${repo})`);
    }
  } catch (err) {
    console.warn(`GitHub releases/latest hata (${owner}/${repo}):`, err instanceof Error ? err.message : err);
  }

  // Fallback: public GitHub web redirect avoids REST API rate limits and expired tokens
  const redirectInfo = await fetchLatestTagViaRedirect(owner, repo);
  if (redirectInfo) {
    const assetBrowserUrl = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/download/${encodeURIComponent(redirectInfo.tag)}/Duman-Setup.exe`;
    const info: CachedGitHubLatestRelease = {
      key,
      tag: redirectInfo.tag,
      version: redirectInfo.version,
      notes: '',
      assetName: 'Duman-Setup.exe',
      assetApiUrl: null,
      assetBrowserUrl,
      fetchedAt: now,
    };
    cachedLatestGitHubRelease = info;
    return info;
  }

  return null;
}

async function streamGitHubAsset(
  assetApiUrl: string,
  _downloadFilename: string,
  githubToken: string,
  res: Response
): Promise<boolean> {
  if (!parseGitHubReleaseUrl(assetApiUrl)) {
    res.status(404).json({ error: 'Release içinde geçerli bir kurulum dosyası bulunamadı.' });
    return true;
  }

  // Request asset with manual redirect so GITHUB_TOKEN is NEVER forwarded to signed storage URLs
  const assetRes = await fetch(assetApiUrl, {
    headers: {
      Authorization: `Bearer ${githubToken}`,
      'User-Agent': 'duman-server',
      'X-GitHub-Api-Version': '2022-11-28',
      Accept: 'application/octet-stream',
    },
    redirect: 'manual',
  });

  if (assetRes.status === 401 || assetRes.status === 403) {
    return false;
  }

  let downloadRes: globalThis.Response = assetRes;
  if (assetRes.status >= 300 && assetRes.status < 400) {
    const location = assetRes.headers.get('location');
    if (!location || !isAllowedGitHubAssetRedirect(location)) {
      res.status(502).json({ error: 'Güvenli indirme yönlendirmesi alınamadı.' });
      return true;
    }
    downloadRes = await fetch(location, { redirect: 'follow' });
  }

  if (!downloadRes.ok || !downloadRes.body) {
    res.status(502).json({ error: 'Kurulum dosyası indirilemedi.' });
    return true;
  }

  const contentLength = downloadRes.headers.get('content-length');
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="Duman-Setup.exe"');
  if (contentLength) {
    res.setHeader('Content-Length', contentLength);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  const nodeStream = Readable.fromWeb(
    downloadRes.body as unknown as Parameters<typeof Readable.fromWeb>[0]
  );
  nodeStream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Dosya akışı sırasında hata oluştu.' });
    } else {
      res.end();
    }
  });
  nodeStream.pipe(res);
  return true;
}

async function proxyPrivateGitHubRelease(
  externalUrl: string,
  githubToken: string,
  res: Response
): Promise<boolean> {
  const parsed = parseGitHubReleaseUrl(externalUrl);
  if (!parsed) return false;

  if (parsed.kind === 'asset') {
    return await streamGitHubAsset(parsed.apiUrl, 'Duman-Setup.exe', githubToken, res);
  }

  // Always prefer the latest GitHub release so updates work without updating DESKTOP_EXE_URL every time
  const latest = await fetchLatestGitHubRelease(parsed.owner, parsed.repo, parsed.filename, true);
  if (latest?.assetApiUrl) {
    const streamed = await streamGitHubAsset(
      latest.assetApiUrl,
      latest.assetName || 'Duman-Setup.exe',
      githubToken,
      res
    );
    if (streamed) return true;
  }
  if (latest?.assetBrowserUrl && isAllowedGitHubAssetRedirect(latest.assetBrowserUrl)) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.redirect(302, latest.assetBrowserUrl);
    return true;
  }

  if (parsed.kind === 'latest') {
    return false;
  }

  const releaseRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/releases/tags/${encodeURIComponent(parsed.tag)}`,
    {
      headers: {
        Authorization: `Bearer ${githubToken}`,
        'User-Agent': 'duman-server',
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }
  );
  if (!releaseRes.ok) {
    return false;
  }
  const releaseData = (await releaseRes.json()) as {
    assets?: Array<{ name?: string; url?: string; browser_download_url?: string }>;
  };
  const match = Array.isArray(releaseData.assets)
    ? pickBestExeAsset(releaseData.assets, parsed.filename)
    : null;
  if (!match?.apiUrl) {
    return false;
  }
  return await streamGitHubAsset(match.apiUrl, match.name, githubToken, res);
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    livekitConfigured: LIVEKIT_CONFIGURED,
    livekitUrl: LIVEKIT_CONFIGURED ? LIVEKIT_URL : null,
    turnConfigured: getIceServersConfig().turnConfigured,
    database: SUPABASE_CONFIGURED ? (supabaseReady ? 'supabase' : 'supabase-pending') : 'local',
    desktopExeAvailable: Boolean(getValidatedDesktopExeUrl() || process.env.GITHUB_REPO || findLocalDesktopExe()),
  });
});

app.get('/api/voice/ice-servers', requireAuth, (_req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getIceServersConfig());
});

function normalizeSemver(raw: string): string | null {
  const cleaned = raw.trim().replace(/^(desktop-)?v/i, '');
  if (!/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(cleaned)) return null;
  return cleaned;
}

function compareSemver(aRaw: string, bRaw: string): number {
  const a = (normalizeSemver(aRaw) || '0.0.0').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const b = (normalizeSemver(bRaw) || '0.0.0').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function readBundledDesktopVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'desktop', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      if (pkg.version) {
        const parsed = normalizeSemver(pkg.version);
        if (parsed) return parsed;
      }
    }
  } catch {
    // Fallback below
  }
  return '1.0.0';
}

app.get('/api/desktop/latest-version', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const externalUrl = getValidatedDesktopExeUrl();
  const envNotes = (process.env.DESKTOP_RELEASE_NOTES || '').trim();
  const envVersionRaw = (process.env.DESKTOP_LATEST_VERSION || '').trim();
  const envVersion = envVersionRaw ? normalizeSemver(envVersionRaw) : null;
  const ghRepo = getGitHubRepoFromEnvOrUrl(externalUrl);
  const bundledVersion = readBundledDesktopVersion();

  let ghRelease: CachedGitHubLatestRelease | null = null;
  if (ghRepo) {
    ghRelease = await fetchLatestGitHubRelease(
      ghRepo.owner,
      ghRepo.repo,
      ghRepo.filename,
      forceRefresh
    );
  }

  const downloadAvailable = Boolean(
    ghRelease?.assetBrowserUrl || externalUrl || findLocalDesktopExe()
  );

  // Pick the best version source: prefer live GitHub Release when available so older env vars cannot pin updates
  if (ghRelease && (!envVersion || compareSemver(ghRelease.version, envVersion) >= 0)) {
    res.json({
      version: ghRelease.version,
      downloadAvailable,
      downloadUrl: '/api/download-desktop',
      notes: envNotes || ghRelease.notes,
      source: 'github',
      assetName: ghRelease.assetName,
    });
    return;
  }

  if (envVersion) {
    res.json({
      version: envVersion,
      downloadAvailable,
      downloadUrl: '/api/download-desktop',
      notes: envNotes,
      source: 'env',
    });
    return;
  }

  const parsedGh = externalUrl ? parseGitHubReleaseUrl(externalUrl) : null;
  if (parsedGh && parsedGh.kind === 'download') {
    const fromTag = normalizeSemver(parsedGh.tag);
    if (fromTag) {
      res.json({
        version: fromTag,
        downloadAvailable,
        downloadUrl: '/api/download-desktop',
        notes: envNotes,
        source: 'tag-url',
      });
      return;
    }
  }

  res.json({
    version: bundledVersion,
    downloadAvailable,
    downloadUrl: '/api/download-desktop',
    notes: envNotes,
    source: 'desktop-package',
  });
});

app.get('/api/download-desktop', async (_req, res) => {
  const externalUrl = getValidatedDesktopExeUrl();
  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  const ghRepo = getGitHubRepoFromEnvOrUrl(externalUrl);

  if (ghRepo && githubToken) {
    try {
      const targetUrl =
        externalUrl && parseGitHubReleaseUrl(externalUrl)
          ? externalUrl
          : `https://github.com/${ghRepo.owner}/${ghRepo.repo}/releases/latest/download/Duman-Setup.exe`;
      const handled = await proxyPrivateGitHubRelease(targetUrl, githubToken, res);
      if (handled) return;
    } catch {
      // Fall through to public latest release redirect below
    }
  }

  // For public GitHub repos, dynamically redirect to the newest release .exe asset
  if (ghRepo) {
    const latest = await fetchLatestGitHubRelease(ghRepo.owner, ghRepo.repo, ghRepo.filename, true);
    if (latest?.assetBrowserUrl && isAllowedGitHubAssetRedirect(latest.assetBrowserUrl)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.redirect(302, latest.assetBrowserUrl);
      return;
    }
  }

  if (externalUrl) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.redirect(302, externalUrl);
    return;
  }

  const localPath = findLocalDesktopExe();
  if (localPath) {
    const stat = fs.statSync(localPath);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Duman-Setup.exe"');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(localPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Masaüstü kurulum dosyası okunamadı.' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
    return;
  }

  res.status(404).json({
    error:
      'Windows kurulum dosyası (.exe) henüz yayınlanmamış. GitHub Actions ile veya masaüstü klasöründen derleyip DESKTOP_EXE_URL değişkenini ayarlayabilirsiniz.',
  });
});

app.get('/api/download-project', (_req, res) => {
  const fileName = 'duman.zip';
  const candidates = [
    path.resolve(process.cwd(), 'public', fileName),
    path.resolve(process.cwd(), 'dist', fileName),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    res.status(404).json({ error: 'İndirilebilir proje ZIP dosyası bulunamadı.' });
    return;
  }
  const buf = fs.readFileSync(filePath);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('Cache-Control', 'no-store');
  res.end(buf);
});

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const rawDisplayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-z0-9._-]{3,24}$/.test(rawUsername)) {
      res.status(400).json({ error: 'Kullanıcı adı 3-24 karakter olmalı ve sadece harf, rakam, nokta, tire veya alt çizgi içermelidir.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
      return;
    }

    const existing = await supabaseFindUserByUsername(rawUsername);
    if (existing) {
      res.status(409).json({ error: 'Bu kullanıcı adı zaten alınmış.' });
      return;
    }

    const displayName = (rawDisplayName || rawUsername).slice(0, 32);
    const passwordHash = await hashPassword(password);
    const newUser: DbUser = {
      id: `usr-${crypto.randomUUID()}`,
      username: rawUsername,
      displayName,
      passwordHash,
      color: pickColor(rawUsername),
      bio: '',
      statusText: '',
      createdAt: new Date().toISOString(),
    };

    if (supabase) {
      try {
        await supabaseInsertUser(newUser);
      } catch (dbErr) {
        const code = (dbErr as { code?: string })?.code;
        if (code === '23505') {
          res.status(409).json({ error: 'Bu kullanıcı adı zaten alınmış.' });
          return;
        }
        res.status(500).json({ error: 'Kullanıcı veritabanına kaydedilemedi. Supabase ayarlarını kontrol edin.' });
        return;
      }
      await refreshWorkspaceFromSupabase();
    }

    upsertCachedUser(newUser);

    // Auto-join default server "Genel Merkez"
    const defaultServer = db.servers.find((s) => s.id === 'srv-genel-merkez') ?? db.servers[0];
    if (defaultServer && !defaultServer.memberIds.includes(newUser.id)) {
      defaultServer.memberIds.push(newUser.id);
      if (supabase) {
        await supabaseUpsertServer(defaultServer);
      }
    }
    persistDb();

    if (defaultServer) {
      io.to(`server:${defaultServer.id}`).emit('server:member_joined', {
        serverId: defaultServer.id,
        member: sanitizeUser(newUser),
      });
    }

    const token = signJwt({ sub: newUser.id, username: newUser.username }, JWT_SECRET);
    setSessionCookie(req, res, token);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Kayıt sırasında bir hata oluştu.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !password) {
      res.status(400).json({ error: 'Kullanıcı adı ve şifre zorunludur.' });
      return;
    }

    const user = await supabaseFindUserByUsername(rawUsername);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
      return;
    }

    const token = signJwt({ sub: user.id, username: user.username }, JWT_SECRET);
    setSessionCookie(req, res, token);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Giriş sırasında bir hata oluştu.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const cookieToken = !bearerToken ? parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] : undefined;
  const user = await authenticateTokenAsync(bearerToken ?? cookieToken).catch(() => null);
  if (user) {
    removeUserStaleEntriesFromAllRooms(user.id);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const refreshedToken = signJwt({ sub: user.id, username: user.username }, JWT_SECRET);
  setSessionCookie(req, res, refreshedToken);
  res.json({ token: refreshedToken, user: sanitizeUser(user) });
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 32) : undefined;
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 160) : undefined;
    const statusText = typeof req.body?.statusText === 'string' ? req.body.statusText.trim().slice(0, 60) : undefined;
    const color = typeof req.body?.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(req.body.color)
      ? req.body.color
      : undefined;

    if (displayName && displayName.length >= 2) user.displayName = displayName;
    if (bio !== undefined) user.bio = bio;
    if (statusText !== undefined) user.statusText = statusText;
    if (color) user.color = color;

    if (supabase) {
      await supabaseUpdateUser(user);
    }
    upsertCachedUser(user);
    persistDb();
    const safe = sanitizeUser(user);
    io.emit('user:updated', { user: safe });
    res.json({ user: safe });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Profil güncellenemedi.' });
  }
});

// Servers & Channels
function buildServerSummary(server: DbServer) {
  const channels = db.channels.filter((c) => c.serverId === server.id && c.type !== 'dm');
  const members = db.users
    .filter((u) => server.memberIds.includes(u.id))
    .map(sanitizeUser);
  return {
    ...server,
    channels,
    members,
  };
}

app.get('/api/servers', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (supabase) {
      await refreshWorkspaceFromSupabase();
    }
    const userId = req.user!.id;
    const servers = db.servers
      .filter((s) => s.memberIds.includes(userId))
      .map(buildServerSummary);
    res.json({
      servers,
      onlineUserIds: getOnlineUserIds(),
      voiceRooms: getVoiceRoomsSnapshot(),
    });
  } catch (err) {
    console.error('Servers fetch error:', err);
    res.status(500).json({ error: 'Sunucu listesi alınamadı.' });
  }
});

app.post('/api/servers', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 40) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Sunucu adı en az 2 karakter olmalıdır.' });
      return;
    }

    const now = new Date().toISOString();
    const serverId = `srv-${crypto.randomUUID()}`;
    const server: DbServer = {
      id: serverId,
      name,
      iconText: makeServerIconText(name),
      color: pickColor(serverId),
      ownerId: user.id,
      inviteCode: makeInviteCode(),
      memberIds: [user.id],
      createdAt: now,
    };

    const textChannel: DbChannel = {
      id: `chn-${crypto.randomUUID()}`,
      serverId,
      name: 'genel',
      topic: `${name} sunucusunun ana metin kanalı.`,
      type: 'text',
      createdAt: now,
    };
    const voiceChannel: DbChannel = {
      id: `chn-${crypto.randomUUID()}`,
      serverId,
      name: 'Sesli Oda',
      topic: 'Anlık sesli sohbet ve ekran paylaşımı.',
      type: 'voice',
      createdAt: now,
    };
    const welcomeMessage: DbMessage = {
      id: `msg-${crypto.randomUUID()}`,
      channelId: textChannel.id,
      authorId: 'system',
      authorName: 'Duman',
      authorColor: server.color,
      content: `${name} sunucusu oluşturuldu. Davet kodu: ${server.inviteCode} — https://mini-discord-byvz.onrender.com/?invite=${server.inviteCode}`,
      attachment: null,
      replyToId: null,
      replyPreview: null,
      reactions: [],
      editedAt: null,
      isSystem: true,
      createdAt: now,
    };

    if (supabase) {
      await supabaseUpsertServer(server);
      await supabaseInsertChannel(textChannel);
      await supabaseInsertChannel(voiceChannel);
      await supabaseInsertMessage(welcomeMessage);
    }

    db.servers.push(server);
    db.channels.push(textChannel, voiceChannel);
    db.messages.push(welcomeMessage);
    persistDb();

    // Make creator's active sockets join the server room
    const userSockets = onlineUsers.get(user.id);
    if (userSockets) {
      for (const sid of userSockets) {
        io.sockets.sockets.get(sid)?.join(`server:${serverId}`);
      }
    }

    res.status(201).json({ server: buildServerSummary(server) });
  } catch (err) {
    console.error('Server create error:', err);
    res.status(500).json({ error: 'Sunucu oluşturulamadı.' });
  }
});

app.post('/api/servers/join', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const code = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    if (!code) {
      res.status(400).json({ error: 'Lütfen geçerli bir davet kodu girin.' });
      return;
    }

    if (supabase) {
      await refreshWorkspaceFromSupabase();
    }

    const server = db.servers.find((s) => s.inviteCode.toUpperCase() === code);
    if (!server) {
      res.status(404).json({ error: 'Bu davet koduna ait bir sunucu bulunamadı.' });
      return;
    }

    const alreadyMember = server.memberIds.includes(user.id);
    if (!alreadyMember) {
      server.memberIds.push(user.id);
      if (supabase) {
        await supabaseUpsertServer(server);
      }
      persistDb();
      io.to(`server:${server.id}`).emit('server:member_joined', {
        serverId: server.id,
        member: sanitizeUser(user),
      });
    }

    const userSockets = onlineUsers.get(user.id);
    if (userSockets) {
      for (const sid of userSockets) {
        io.sockets.sockets.get(sid)?.join(`server:${server.id}`);
      }
    }

    res.json({ server: buildServerSummary(server), alreadyMember });
  } catch (err) {
    console.error('Server join error:', err);
    res.status(500).json({ error: 'Sunucuya katılınamadı.' });
  }
});

app.post('/api/servers/:serverId/invite', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const server = db.servers.find((s) => s.id === req.params.serverId);
    if (!server) {
      res.status(404).json({ error: 'Sunucu bulunamadı.' });
      return;
    }
    if (server.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Davet kodunu yalnızca sunucu sahibi yenileyebilir.' });
      return;
    }
    server.inviteCode = makeInviteCode();
    if (supabase) {
      await supabaseUpsertServer(server);
    }
    persistDb();
    res.json({ inviteCode: server.inviteCode });
  } catch (err) {
    console.error('Invite regenerate error:', err);
    res.status(500).json({ error: 'Davet kodu yenilenemedi.' });
  }
});

app.post('/api/servers/:serverId/channels', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const server = db.servers.find((s) => s.id === req.params.serverId);
    if (!server) {
      res.status(404).json({ error: 'Sunucu bulunamadı.' });
      return;
    }
    if (!server.memberIds.includes(req.user!.id)) {
      res.status(403).json({ error: 'Bu sunucuya erişiminiz yok.' });
      return;
    }
    if (server.ownerId !== 'system' && server.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Kanal oluşturmak için sunucu sahibi olmalısınız.' });
      return;
    }

    const type = req.body?.type === 'voice' ? 'voice' : 'text';
    const name = normalizeChannelName(typeof req.body?.name === 'string' ? req.body.name : '', type);
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 120) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Kanal adı en az 2 geçerli karakter olmalıdır.' });
      return;
    }

    const channel: DbChannel = {
      id: `chn-${crypto.randomUUID()}`,
      serverId: server.id,
      name,
      topic,
      type,
      createdAt: new Date().toISOString(),
    };

    if (supabase) {
      await supabaseInsertChannel(channel);
    }

    db.channels.push(channel);
    persistDb();

    io.to(`server:${server.id}`).emit('channel:created', { channel });
    res.status(201).json({ channel });
  } catch (err) {
    console.error('Channel create error:', err);
    res.status(500).json({ error: 'Kanal oluşturulamadı.' });
  }
});

app.patch('/api/channels/:channelId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const channel = db.channels.find((c) => c.id === req.params.channelId);
    if (!channel || channel.type === 'dm') {
      res.status(404).json({ error: 'Kanal bulunamadı.' });
      return;
    }
    const server = channel.serverId ? db.servers.find((s) => s.id === channel.serverId) : null;
    if (!server || !server.memberIds.includes(req.user!.id)) {
      res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
      return;
    }
    if (server.ownerId !== 'system' && server.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Kanalı düzenlemek için sunucu sahibi olmalısınız.' });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name : channel.name;
    const name = normalizeChannelName(rawName, channel.type);
    if (name.length < 2) {
      res.status(400).json({ error: 'Kanal adı en az 2 geçerli karakter olmalıdır.' });
      return;
    }
    const topic =
      typeof req.body?.topic === 'string'
        ? req.body.topic.trim().slice(0, 120)
        : channel.topic;

    channel.name = name;
    channel.topic = topic;

    if (supabase) {
      await supabaseUpdateChannel(channel);
    }
    persistDb();

    io.to(`server:${server.id}`).emit('channel:updated', { channel });
    res.json({ channel });
  } catch (err) {
    console.error('Channel update error:', err);
    res.status(500).json({ error: 'Kanal güncellenemedi.' });
  }
});

app.delete('/api/channels/:channelId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const idx = db.channels.findIndex((c) => c.id === req.params.channelId);
    if (idx === -1) {
      res.status(404).json({ error: 'Kanal bulunamadı.' });
      return;
    }
    const channel = db.channels[idx];
    const server = channel.serverId ? db.servers.find((s) => s.id === channel.serverId) : null;
    if (!server || !server.memberIds.includes(req.user!.id)) {
      res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
      return;
    }
    if (server.ownerId !== 'system' && server.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Kanalı silmek için sunucu sahibi olmalısınız.' });
      return;
    }
    const serverChannels = db.channels.filter((c) => c.serverId === server.id && c.type === channel.type);
    if (channel.type === 'text' && serverChannels.length <= 1) {
      res.status(400).json({ error: 'Sunucudaki son metin kanalı silinemez.' });
      return;
    }

    if (supabase) {
      await supabaseDeleteChannel(channel.id);
    }

    // If a voice channel is deleted while occupied, cleanly eject participants
    if (channel.type === 'voice') {
      const room = voiceRooms.get(channel.id);
      if (room) {
        for (const sid of Array.from(room.keys())) {
          clearVoiceReconnectTimer(sid);
          io.sockets.sockets.get(sid)?.leave(`voice:${channel.id}`);
        }
        voiceRooms.delete(channel.id);
        io.emit('voice:update', { channelId: channel.id, participants: [] });
      }
    }

    db.channels.splice(idx, 1);
    db.messages = db.messages.filter((m) => m.channelId !== channel.id);
    persistDb();

    io.to(`server:${server.id}`).emit('channel:deleted', { serverId: server.id, channelId: channel.id });
    res.json({ ok: true });
  } catch (err) {
    console.error('Channel delete error:', err);
    res.status(500).json({ error: 'Kanal silinemedi.' });
  }
});

// Direct Messages
app.get('/api/dm/conversations', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const dmChannels = db.channels.filter((c) => c.type === 'dm' && c.memberIds?.includes(userId));
  const conversations = dmChannels
    .map((c) => {
      const peerId = c.memberIds?.find((id) => id !== userId);
      const peer = db.users.find((u) => u.id === peerId);
      if (!peer) return null;
      const msgs = db.messages.filter((m) => m.channelId === c.id);
      const lastMessage = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      return {
        channelId: c.id,
        peer: sanitizeUser(peer),
        lastMessage,
        updatedAt: lastMessage?.createdAt ?? c.createdAt,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

  res.json({ conversations });
});

app.post('/api/dm/open', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const peerId = typeof req.body?.peerId === 'string' ? req.body.peerId : '';
    if (!peerId || peerId === userId) {
      res.status(400).json({ error: 'Geçersiz kullanıcı seçildi.' });
      return;
    }
    const peer = db.users.find((u) => u.id === peerId) ?? (await supabaseFindUserById(peerId));
    if (!peer) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }
    const sharesServer = db.servers.some(
      (s) => s.memberIds.includes(userId) && s.memberIds.includes(peerId)
    );
    if (!sharesServer) {
      res.status(403).json({ error: 'Özel mesaj başlatmak için aynı sunucuda olmalısınız.' });
      return;
    }

    let dm = db.channels.find(
      (c) =>
        c.type === 'dm' &&
        c.memberIds?.length === 2 &&
        c.memberIds.includes(userId) &&
        c.memberIds.includes(peerId)
    );

    if (!dm) {
      dm = {
        id: `dm-${crypto.randomUUID()}`,
        serverId: null,
        name: peer.displayName,
        topic: `${peer.displayName} ile özel sohbet`,
        type: 'dm',
        memberIds: [userId, peerId],
        createdAt: new Date().toISOString(),
      };
      if (supabase) {
        await supabaseInsertChannel(dm);
      }
      db.channels.push(dm);
      persistDb();
    }

    const msgs = db.messages.filter((m) => m.channelId === dm!.id);
    const lastMessage = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    res.json({
      conversation: {
        channelId: dm.id,
        peer: sanitizeUser(peer),
        lastMessage,
        updatedAt: lastMessage?.createdAt ?? dm.createdAt,
      },
    });
  } catch (err) {
    console.error('DM open error:', err);
    res.status(500).json({ error: 'Özel mesaj açılamadı.' });
  }
});

// Messages
app.get('/api/channels/:channelId/messages', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const channel = db.channels.find((c) => c.id === req.params.channelId);
    if (!channel) {
      res.status(404).json({ error: 'Kanal bulunamadı.' });
      return;
    }
    if (!canAccessChannel(req.user!.id, channel)) {
      res.status(403).json({ error: 'Bu kanala erişiminiz yok.' });
      return;
    }

    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

    let list = supabase
      ? await supabaseLoadChannelMessages(channel.id, limit)
      : db.messages.filter((m) => m.channelId === channel.id);

    if (query) {
      list = list.filter(
        (m) => m.content.toLowerCase().includes(query) || m.authorName.toLowerCase().includes(query)
      );
    }

    res.json({ messages: list.slice(-limit) });
  } catch (err) {
    console.error('Messages fetch error:', err);
    res.status(500).json({ error: 'Mesajlar alınamadı.' });
  }
});

app.post('/api/channels/:channelId/messages', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const channel = db.channels.find((c) => c.id === req.params.channelId);
    if (!channel) {
      res.status(404).json({ error: 'Kanal bulunamadı.' });
      return;
    }
    if (!canAccessChannel(user.id, channel)) {
      res.status(403).json({ error: 'Bu kanala mesaj gönderemezsiniz.' });
      return;
    }

    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
    const rawAtt = req.body?.attachment as Partial<DbAttachment> | null | undefined;
    let attachment: DbAttachment | null = null;

    if (rawAtt && typeof rawAtt.url === 'string' && rawAtt.url.startsWith('/api/uploads/')) {
      const filename = path.basename(rawAtt.url);
      const resolved = path.resolve(UPLOADS_DIR, filename);
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        attachment = {
          id: typeof rawAtt.id === 'string' ? rawAtt.id : crypto.randomUUID(),
          name: typeof rawAtt.name === 'string' ? rawAtt.name.slice(0, 120) : filename,
          url: `/api/uploads/${filename}`,
          mimeType: typeof rawAtt.mimeType === 'string' ? rawAtt.mimeType : 'application/octet-stream',
          size: typeof rawAtt.size === 'number' ? rawAtt.size : 0,
          isImage: Boolean(rawAtt.isImage),
        };
      }
    }

    if (!content && !attachment) {
      res.status(400).json({ error: 'Mesaj veya dosya eki boş olamaz.' });
      return;
    }

    let replyToId: string | null = null;
    let replyPreview: { authorName: string; content: string } | null = null;
    if (typeof req.body?.replyToId === 'string') {
      const target = db.messages.find((m) => m.id === req.body.replyToId && m.channelId === channel.id);
      if (target) {
        replyToId = target.id;
        replyPreview = {
          authorName: target.authorName,
          content: (target.content || target.attachment?.name || 'Dosya eki').slice(0, 100),
        };
      }
    }

    const message: DbMessage = {
      id: `msg-${crypto.randomUUID()}`,
      channelId: channel.id,
      authorId: user.id,
      authorName: user.displayName,
      authorColor: user.color,
      content,
      attachment,
      replyToId,
      replyPreview,
      reactions: [],
      editedAt: null,
      createdAt: new Date().toISOString(),
    };

    if (supabase) {
      await supabaseInsertMessage(message);
    }

    db.messages.push(message);
    persistDb();

    if (channel.type === 'dm' && channel.memberIds) {
      for (const memberId of channel.memberIds) {
        io.to(`user:${memberId}`).emit('message:new', { message, isDm: true });
      }
    } else if (channel.serverId) {
      io.to(`server:${channel.serverId}`).emit('message:new', { message, isDm: false });
    }

    res.status(201).json({ message });
  } catch (err) {
    console.error('Message create error:', err);
    res.status(500).json({ error: 'Mesaj gönderilemedi.' });
  }
});

app.patch('/api/messages/:messageId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const message = db.messages.find((m) => m.id === req.params.messageId);
    if (!message) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }
    if (message.authorId !== req.user!.id) {
      res.status(403).json({ error: 'Yalnızca kendi mesajlarınızı düzenleyebilirsiniz.' });
      return;
    }
    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
    if (!content) {
      res.status(400).json({ error: 'Mesaj içeriği boş olamaz.' });
      return;
    }
    message.content = content;
    message.editedAt = new Date().toISOString();
    if (supabase) {
      await supabaseUpdateMessage(message);
    }
    persistDb();

    const channel = db.channels.find((c) => c.id === message.channelId);
    if (channel?.type === 'dm' && channel.memberIds) {
      for (const mid of channel.memberIds) io.to(`user:${mid}`).emit('message:updated', { message });
    } else if (channel?.serverId) {
      io.to(`server:${channel.serverId}`).emit('message:updated', { message });
    }

    res.json({ message });
  } catch (err) {
    console.error('Message edit error:', err);
    res.status(500).json({ error: 'Mesaj güncellenemedi.' });
  }
});

app.delete('/api/messages/:messageId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const idx = db.messages.findIndex((m) => m.id === req.params.messageId);
    if (idx === -1) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }
    const message = db.messages[idx];
    const channel = db.channels.find((c) => c.id === message.channelId);
    const server = channel?.serverId ? db.servers.find((s) => s.id === channel.serverId) : null;
    const isOwner = Boolean(server && server.ownerId === req.user!.id);

    if (message.authorId !== req.user!.id && !isOwner) {
      res.status(403).json({ error: 'Bu mesajı silme yetkiniz yok.' });
      return;
    }

    if (supabase) {
      await supabaseDeleteMessage(message.id);
    }

    db.messages.splice(idx, 1);
    persistDb();

    if (channel?.type === 'dm' && channel.memberIds) {
      for (const mid of channel.memberIds) {
        io.to(`user:${mid}`).emit('message:deleted', { channelId: message.channelId, messageId: message.id });
      }
    } else if (channel?.serverId) {
      io.to(`server:${channel.serverId}`).emit('message:deleted', { channelId: message.channelId, messageId: message.id });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Message delete error:', err);
    res.status(500).json({ error: 'Mesaj silinemedi.' });
  }
});

app.post('/api/messages/:messageId/reactions', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 12) : '';
    if (!emoji) {
      res.status(400).json({ error: 'Geçersiz emoji.' });
      return;
    }
    const message = db.messages.find((m) => m.id === req.params.messageId);
    if (!message) {
      res.status(404).json({ error: 'Mesaj bulunamadı.' });
      return;
    }
    const channel = db.channels.find((c) => c.id === message.channelId);
    if (!channel || !canAccessChannel(userId, channel)) {
      res.status(403).json({ error: 'Bu mesaja tepki ekleyemezsiniz.' });
      return;
    }

    let reaction = message.reactions.find((r) => r.emoji === emoji);
    if (!reaction) {
      reaction = { emoji, userIds: [userId] };
      message.reactions.push(reaction);
    } else if (reaction.userIds.includes(userId)) {
      reaction.userIds = reaction.userIds.filter((id) => id !== userId);
      if (reaction.userIds.length === 0) {
        message.reactions = message.reactions.filter((r) => r.emoji !== emoji);
      }
    } else {
      reaction.userIds.push(userId);
    }

    if (supabase) {
      await supabaseUpdateMessageReactions(message.id, message.reactions);
    }

    persistDb();

    if (channel.type === 'dm' && channel.memberIds) {
      for (const mid of channel.memberIds) {
        io.to(`user:${mid}`).emit('message:reaction', {
          channelId: message.channelId,
          messageId: message.id,
          reactions: message.reactions,
        });
      }
    } else if (channel.serverId) {
      io.to(`server:${channel.serverId}`).emit('message:reaction', {
        channelId: message.channelId,
        messageId: message.id,
        reactions: message.reactions,
      });
    }

    res.json({ reactions: message.reactions });
  } catch (err) {
    console.error('Reaction error:', err);
    res.status(500).json({ error: 'Tepki kaydedilemedi.' });
  }
});

// Uploads
app.post('/api/uploads', requireAuth, (req: AuthedRequest, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Dosya yüklenemedi.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Dosya seçilmedi.' });
      return;
    }
    const ext = path.extname(req.file.filename).toLowerCase();
    const attachment: DbAttachment = {
      id: crypto.randomUUID(),
      name: req.file.originalname.slice(0, 120),
      url: `/api/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
      size: req.file.size,
      isImage: IMAGE_EXTS.has(ext),
    };
    res.status(201).json({ attachment });
  });
});

app.get('/api/uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Dosya bulunamadı.' });
    return;
  }
  const ext = path.extname(safeName).toLowerCase();
  if (!IMAGE_EXTS.has(ext)) {
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

// LiveKit token endpoint (falls back to built-in WebRTC signaling when LiveKit env vars are unset)
app.post('/api/livekit/token', requireAuth, (req: AuthedRequest, res) => {
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : '';
  const channel = db.channels.find((c) => c.id === channelId && c.type === 'voice');
  if (!channel) {
    res.status(404).json({ error: 'Sesli kanal bulunamadı.' });
    return;
  }
  if (!canAccessChannel(req.user!.id, channel)) {
    res.status(403).json({ error: 'Bu sesli kanala katılma yetkiniz yok.' });
    return;
  }
  if (!LIVEKIT_CONFIGURED) {
    res.json({ configured: false, mode: 'webrtc' });
    return;
  }
  const token = signJwt(
    {
      iss: LIVEKIT_API_KEY,
      sub: req.user!.id,
      name: req.user!.displayName,
      video: {
        roomJoin: true,
        room: channel.id,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      },
    },
    LIVEKIT_API_SECRET,
    60 * 60 * 2
  );
  res.json({
    configured: true,
    mode: 'livekit',
    url: LIVEKIT_URL,
    token,
  });
});

// Games leaderboard & mini-game score submission
const MINI_GAME_IDS = new Set<GameId>(['reflex', 'snake', 'xox', 'jump']);

app.get('/api/games/leaderboard', requireAuth, (_req: AuthedRequest, res) => {
  const leaderboard = gameScoreStore.getLeaderboard((uid) => {
    const found = db.users.find((u) => u.id === uid);
    return found ? { id: found.id, displayName: found.displayName, color: found.color } : undefined;
  });
  res.json(leaderboard);
});

app.post('/api/games/score', requireAuth, (req: AuthedRequest, res) => {
  const rawGame = typeof req.body?.game === 'string' ? req.body.game : '';
  if (!MINI_GAME_IDS.has(rawGame as GameId)) {
    res.status(400).json({ error: 'Geçersiz oyun türü.' });
    return;
  }
  const score = Number(req.body?.score);
  if (!Number.isFinite(score) || score < 0 || score > 100_000) {
    res.status(400).json({ error: 'Geçersiz skor değeri.' });
    return;
  }
  const won = Boolean(req.body?.won);
  const entry = gameScoreStore.recordScore(
    { id: req.user!.id, displayName: req.user!.displayName, color: req.user!.color },
    rawGame as GameId,
    score,
    won
  );
  gameLobbyManager.broadcastLeaderboard();
  res.json({ ok: true, entry });
});

// Reject unknown API routes with JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'İstenen API uç noktası bulunamadı.' });
});

// Guard same-origin on mutating non-API fallback is unnecessary; mount Vite or static dist
async function start(): Promise<void> {
  if (SUPABASE_CONFIGURED) {
    await syncAllFromSupabase();
  } else {
    console.log('SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY tanımlı değil; yerel data/db.json depolaması kullanılıyor.');
  }

  if (!IS_PROD) {
    const enableHmr = process.env.ENABLE_HMR === 'true';
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr ? { server: httpServer } : false,
        ws: enableHmr ? { server: httpServer, path: '/__vite_hmr' } : false,
      },
      appType: 'spa',
    });

    if (!enableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) {
            next();
            return;
          }
          const patchedCode = result.code
            .replace('await wsTransport.connect(handlers);', 'return;')
            .replace(
              'ws.send(JSON.stringify(data));',
              'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
            );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(patchedCode);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(DIST_DIR)) {
      app.use(express.static(DIST_DIR));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
          res.status(404).end();
          return;
        }
        res.sendFile(path.join(DIST_DIR, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('İstemci derlemesi bulunamadı. Lütfen önce "npm run build" çalıştırın.');
      });
    }
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`Duman sunucusu çalışıyor: http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

start().catch((err) => {
  console.error('Sunucu başlatılamadı:', err);
  process.exit(1);
});
