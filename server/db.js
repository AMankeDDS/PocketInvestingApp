/* Postgres access. Each app collection is its own table (id + JSONB document),
   which keeps the demo flexible; the real product would use fully normalized tables. */
const { Pool } = require('pg');
const crypto = require('crypto');

const COLS = ['profiles','portfolios','groups','memberships','posts','reactions','comments','follows','proposals','votes',
  'copyRequests','trades','copies','reports','joinRequests','reviews','suggestions','dividends','meetings','groupWatch','studies','recurring','badges','blocks','saves','goals','leagues','leagueMembers','pollVotes','pitches','challenges','journal','predictions'];
const LIMITED = { posts: 400, trades: 400, comments: 400, dividends: 400 };
const table = col => 'doc_' + col.replace(/[A-Z]/g, c => '_' + c.toLowerCase());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 10
});

async function migrate(){
  /* A database from an older version of the app (user ids stored as uuid) can't be upgraded in place. Say so plainly. */
  const idType = (await pool.query(`SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'id'`)).rows[0];
  if (idType && idType.data_type !== 'text') throw new Error(`This database was made by an older version of the app (users.id is ${idType.data_type}, not text). Connect this service to a new, empty Postgres database (in Railway: add a Postgres database and point DATABASE_URL at it).`);
  for (const c of COLS){
    await pool.query(`CREATE TABLE IF NOT EXISTS ${table(c)} (id text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`);
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, username text UNIQUE NOT NULL, display_name text NOT NULL, pass_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sessions (token text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL)`);
  for (const col of ['is_admin boolean NOT NULL DEFAULT false', 'disabled boolean NOT NULL DEFAULT false', 'invite_code text', 'signup_source text', 'signup_detail text', 'terms_accepted_at timestamptz', 'terms_version text', 'last_seen_at timestamptz'])
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col}`);
  await pool.query(`CREATE TABLE IF NOT EXISTS invite_codes (code text PRIMARY KEY, label text, max_uses int, uses int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS password_resets (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, used boolean NOT NULL DEFAULT false)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS feedback (id text PRIMARY KEY, user_id text, screen text, body text NOT NULL, ua text, status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS client_errors (id bigserial PRIMARY KEY, user_id text, message text, stack text, url text, ua text, created_at timestamptz NOT NULL DEFAULT now())`);
  for (const c of ['source text', 'version text']) await pool.query(`ALTER TABLE client_errors ADD COLUMN IF NOT EXISTS ${c}`);
  await pool.query(`CREATE TABLE IF NOT EXISTS push_subs (endpoint text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, sub jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS events (id bigserial PRIMARY KEY, user_id text, name text NOT NULL, props jsonb, ts timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS events_ts ON events (ts)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS doc_memberships_gid ON doc_memberships ((data->>'gid'))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS doc_copy_requests_member ON doc_copy_requests ((data->>'memberPid'))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS doc_trades_pid ON doc_trades ((data->>'pid'))`);
  await pool.query(`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_used_at timestamptz`);
  await pool.query(`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS acting_admin text`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false`);
  await pool.query(`CREATE TABLE IF NOT EXISTS security_events (id bigserial PRIMARY KEY, user_id text NOT NULL, kind text NOT NULL, detail text, ip text, ua text, ts timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS security_events_user ON security_events (user_id, id)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS admin_log (id bigserial PRIMARY KEY, user_id text, action text NOT NULL, detail text, status int, ts timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS waitlist (id serial PRIMARY KEY, email text UNIQUE NOT NULL, name text, how text, club_size text, note text, source text, invited_code text, invited_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS wants text`); /* what they want to start with: real, link or practice */
}

const newId = () => crypto.randomBytes(10).toString('hex');
const withId = (id, data) => Object.assign({ id }, data);

/* Run fn inside a transaction. Every write is recorded so it can be
   broadcast to connected browsers after the commit. */
async function withTx(fn){
  const client = await pool.connect();
  const changes = [];
  const tx = {
    newId,
    async get(col, id, opt = {}){
      const r = await client.query(`SELECT data FROM ${table(col)} WHERE id = $1${opt.lock ? ' FOR UPDATE' : ''}`, [id]);
      return r.rows[0] ? withId(id, r.rows[0].data) : null;
    },
    async find(col, where = {}){
      const keys = Object.keys(where);
      const sql = `SELECT id, data FROM ${table(col)}` + (keys.length ? ' WHERE ' + keys.map((k, i) => `data->>'${k.replace(/[^a-zA-Z]/g, '')}' = $${i + 1}`).join(' AND ') : '');
      const r = await client.query(sql, keys.map(k => String(where[k])));
      return r.rows.map(x => withId(x.id, x.data));
    },
    async set(col, id, data){
      const clean = Object.assign({}, data); delete clean.id;
      await client.query(`INSERT INTO ${table(col)} (id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [id, clean]);
      changes.push({ col, id, data: withId(id, clean) });
      return withId(id, clean);
    },
    async update(col, id, patch){
      const cur = await tx.get(col, id, { lock: true });
      if (!cur) throw Object.assign(new Error('Missing document ' + col + '/' + id), { userFacing: true });
      return tx.set(col, id, Object.assign(cur, patch));
    },
    async del(col, id){
      await client.query(`DELETE FROM ${table(col)} WHERE id = $1`, [id]);
      changes.push({ col, id, data: null });
    },
    async wipe(col){ await client.query(`DELETE FROM ${table(col)}`); changes.push({ col, wipe: true }); },
    async getSetting(key, dflt){ const r = await client.query('SELECT value FROM settings WHERE key = $1', [key]); return r.rows[0] ? r.rows[0].value : dflt; },
    async setSetting(key, value){ await client.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, JSON.stringify(value)]); changes.push({ setting: key, value }); },
    query: (sql, params) => client.query(sql, params)
  };
  try {
    await client.query('BEGIN');
    const out = await fn(tx);
    await client.query('COMMIT');
    for (const n of tx.__notes || []) changes.push({ col: '_notify', pids: n.pids, payload: n.payload });
    return { out, changes };
  } catch (e){
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

async function snapshot(){
  const out = {};
  for (const c of COLS){
    const lim = LIMITED[c];
    const r = await pool.query(`SELECT id, data FROM ${table(c)}` + (lim ? ` ORDER BY (data->>'ts')::bigint DESC NULLS LAST LIMIT ${lim}` : ''));
    out[c] = r.rows.map(x => withId(x.id, x.data));
  }
  const s = await pool.query(`SELECT key, value FROM settings WHERE key IN ('clock','announcement','inviteOnly','sampleActivity')`);
  const st = Object.fromEntries(s.rows.map(r => [r.key, r.value]));
  return { collections: out, settings: { clock: st.clock || 'live', announcement: st.announcement || null, inviteOnly: st.inviteOnly !== false, sampleActivity: st.sampleActivity || { posts: true, trades: true, groupTrades: false } } };
}

module.exports = { pool, COLS, table, migrate, withTx, snapshot, newId };
