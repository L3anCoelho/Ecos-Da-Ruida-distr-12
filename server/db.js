// Banco do modo online: Supabase (Postgres).
// As tabelas ficam no schema "jogo", fechado para a API; o servidor só
// acessa os dados pelas funções public.jogo_* (ver server/supabase-schema.sql).
// Configuração: variáveis SUPABASE_URL e SUPABASE_KEY, ou o arquivo
// server/supabase.local.json { "url": "...", "key": "sb_publishable_..." }.
// DB=memory usa um banco em memória (testes automatizados).
import fs from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function loadSupabaseConfig() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(new URL('./supabase.local.json', import.meta.url), 'utf8'));
  } catch {
    /* sem arquivo */
  }
  const url = process.env.SUPABASE_URL || file.url;
  const key = process.env.SUPABASE_KEY || file.key;
  if (!url || !key)
    throw new Error(
      'Supabase não configurado: defina SUPABASE_URL e SUPABASE_KEY ou crie server/supabase.local.json (veja o README).',
    );
  return { url: url.replace(/\/$/, ''), key };
}

export class SupabaseDB {
  constructor({ url, key }) {
    this.url = url;
    this.key = key;
    this.label = `Supabase (${new URL(url).hostname})`;
  }

  async rpc(fn, args) {
    const res = await fetch(`${this.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${fn}: HTTP ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }

  /** Faz login; cria a conta se o apelido ainda não existir. */
  login(username, password, worldId, colorCount) {
    return this.rpc('jogo_login', {
      p_username: username,
      p_password: password,
      p_world: worldId,
      p_color_count: colorCount,
    });
  }

  saveState(token, worldId, x, y, dir) {
    return this.rpc('jogo_save_state', { p_token: token, p_world: worldId, p_x: x, p_y: y, p_dir: dir | 0 });
  }

  addChat(token, body) {
    return this.rpc('jogo_add_chat', { p_token: token, p_body: body });
  }

  endSession(token) {
    return this.rpc('jogo_end_session', { p_token: token });
  }
}

/** Mesma interface, em memória (usado pelos testes; não persiste). */
export class MemoryDB {
  constructor() {
    this.label = 'memória (teste)';
    this.players = [];
    this.states = new Map();
    this.chat = [];
    this.sessions = new Map();
  }

  async login(username, password, worldId, colorCount) {
    if (!/^[A-Za-z0-9_\-À-ÿ]{3,16}$/.test(username || ''))
      return { ok: false, error: 'Apelido inválido: use 3 a 16 letras, números, _ ou -.' };
    if (!password || password.length < 4 || password.length > 64)
      return { ok: false, error: 'A senha precisa ter entre 4 e 64 caracteres.' };
    let p = this.players.find((q) => q.username.toLowerCase() === username.toLowerCase());
    let created = false;
    if (p) {
      const test = scryptSync(password, p.salt, 32);
      if (!timingSafeEqual(test, p.hash)) return { ok: false, error: 'Senha incorreta para este apelido.' };
    } else {
      const salt = randomBytes(16);
      p = {
        id: this.players.length + 1,
        username,
        salt,
        hash: scryptSync(password, salt, 32),
        color: this.players.length % colorCount,
      };
      this.players.push(p);
      created = true;
    }
    const token = randomBytes(24).toString('hex');
    this.sessions.set(token, { playerId: p.id, ended: false });
    const st = this.states.get(p.id);
    return {
      ok: true,
      created,
      token,
      player: { id: p.id, username: p.username, color: p.color },
      state: st && st.world === worldId ? { x: st.x, y: st.y, dir: st.dir } : null,
      chat: this.chat.slice(-40),
    };
  }

  async saveState(token, worldId, x, y, dir) {
    const s = this.sessions.get(token);
    if (!s || s.ended) return false;
    this.states.set(s.playerId, { world: worldId, x, y, dir });
    return true;
  }

  async addChat(token, body) {
    const s = this.sessions.get(token);
    if (!s || s.ended) return false;
    const p = this.players.find((q) => q.id === s.playerId);
    this.chat.push({ id: this.chat.length + 1, name: p.username, text: body, at: new Date().toISOString() });
    return true;
  }

  async endSession(token) {
    const s = this.sessions.get(token);
    if (s) s.ended = true;
    return !!s;
  }
}

export function openDatabase() {
  return process.env.DB === 'memory' ? new MemoryDB() : new SupabaseDB(loadSupabaseConfig());
}
