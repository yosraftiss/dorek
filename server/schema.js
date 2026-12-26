// Structure de la base. Chaque hôpital est un « locataire » : ses lignes portent hospital_id, et chaque route filtre dessus.
export const MIGRATIONS = [`
CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE hospitals (
  id text PRIMARY KEY, slug text UNIQUE NOT NULL, name_ar text NOT NULL, name_fr text NOT NULL, name_en text NOT NULL, city text NOT NULL DEFAULT '',
  lat double precision, lng double precision, listed boolean NOT NULL DEFAULT false, suspended boolean NOT NULL DEFAULT false, demo boolean NOT NULL DEFAULT false, scale double precision NOT NULL DEFAULT 1,
  buffer_min int NOT NULL DEFAULT 10, open_min int NOT NULL DEFAULT 480, close_min int NOT NULL DEFAULT 840, days text NOT NULL DEFAULT '123456', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE services (
  id text PRIMARY KEY, hospital_id text NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE, letter text NOT NULL, icon text NOT NULL, name_ar text NOT NULL, name_fr text NOT NULL, name_en text NOT NULL,
  avg_min double precision NOT NULL, live_avg double precision, doctors int NOT NULL DEFAULT 1, room text NOT NULL DEFAULT '1', is_open boolean NOT NULL DEFAULT true, delay_min double precision NOT NULL DEFAULT 0, delay_at timestamptz,
  prep_ar text NOT NULL DEFAULT '', prep_fr text NOT NULL DEFAULT '', prep_en text NOT NULL DEFAULT '', human_until timestamptz, position int NOT NULL DEFAULT 0, UNIQUE (hospital_id, letter));
CREATE TABLE users (
  id text PRIMARY KEY, hospital_id text REFERENCES hospitals(id) ON DELETE CASCADE, service_id text REFERENCES services(id) ON DELETE SET NULL, role text NOT NULL CHECK (role IN ('patient','doctor','reception','admin','owner')),
  name text NOT NULL, login text UNIQUE NOT NULL, phone text, pass_hash text NOT NULL, must_change boolean NOT NULL DEFAULT false, disabled boolean NOT NULL DEFAULT false, lang text NOT NULL DEFAULT 'ar', birth_year int, consent boolean NOT NULL DEFAULT true, health_enc text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE family (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, name text NOT NULL, birth_year int);
CREATE TABLE tickets (
  id text PRIMARY KEY, token text UNIQUE NOT NULL, hospital_id text NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE, service_id text NOT NULL REFERENCES services(id) ON DELETE CASCADE, day text NOT NULL, num int NOT NULL, code text NOT NULL,
  state text NOT NULL DEFAULT 'waiting', place text NOT NULL DEFAULT 'home', sort double precision NOT NULL, priority text NOT NULL DEFAULT 'none', channel text NOT NULL, user_id text REFERENCES users(id) ON DELETE SET NULL, family_id text REFERENCES family(id) ON DELETE SET NULL,
  person text NOT NULL DEFAULT '', birth_year int, phone text, lang text NOT NULL DEFAULT 'ar', km double precision NOT NULL DEFAULT 5, mode text NOT NULL DEFAULT 'car', not_before timestamptz, doctor_id text REFERENCES users(id) ON DELETE SET NULL,
  alerts jsonb NOT NULL DEFAULT '{}', missed int NOT NULL DEFAULT 0, predicted_at timestamptz, created_at timestamptz NOT NULL, left_at timestamptz, arrives_at timestamptz, arrived_at timestamptz, called_at timestamptz, finished_at timestamptz, UNIQUE (service_id, day, num));
CREATE INDEX tickets_live ON tickets (service_id, day, state, sort);
CREATE INDEX tickets_hospital ON tickets (hospital_id, day);
CREATE INDEX tickets_user ON tickets (user_id, created_at);
CREATE TABLE ticket_events (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ticket_id text NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, kind text NOT NULL, data jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL);
CREATE INDEX events_ticket ON ticket_events (ticket_id, id);
CREATE TABLE appointments (
  id text PRIMARY KEY, hospital_id text NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE, service_id text NOT NULL REFERENCES services(id) ON DELETE CASCADE, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, family_id text REFERENCES family(id) ON DELETE SET NULL,
  person text NOT NULL, day text NOT NULL, minute int NOT NULL, state text NOT NULL DEFAULT 'booked', reminders jsonb NOT NULL DEFAULT '{}', ticket_id text REFERENCES tickets(id) ON DELETE SET NULL, created_at timestamptz NOT NULL);
CREATE INDEX appointments_slot ON appointments (service_id, day, minute);
CREATE TABLE prescriptions (id text PRIMARY KEY, hospital_id text NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE, ticket_id text REFERENCES tickets(id) ON DELETE SET NULL, user_id text REFERENCES users(id) ON DELETE CASCADE, doctor_id text REFERENCES users(id) ON DELETE SET NULL, doctor text NOT NULL, person text NOT NULL DEFAULT '', code text UNIQUE NOT NULL, items_enc text NOT NULL, at timestamptz NOT NULL);
CREATE TABLE notes (id text PRIMARY KEY, hospital_id text NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE, ticket_id text NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, user_id text REFERENCES users(id) ON DELETE CASCADE, doctor text NOT NULL, note_enc text NOT NULL, at timestamptz NOT NULL);
CREATE TABLE doses (user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, key text NOT NULL, day text NOT NULL, PRIMARY KEY (user_id, key, day));
CREATE TABLE access_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, hospital_id text REFERENCES hospitals(id) ON DELETE CASCADE, user_id text REFERENCES users(id) ON DELETE CASCADE, actor_id text, actor text NOT NULL, action text NOT NULL, at timestamptz NOT NULL);
CREATE TABLE push_subs (endpoint text PRIMARY KEY, keys jsonb NOT NULL, ticket_id text REFERENCES tickets(id) ON DELETE CASCADE, user_id text REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE outbox (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, hospital_id text REFERENCES hospitals(id) ON DELETE CASCADE, phone text NOT NULL, body text NOT NULL, status text NOT NULL, at timestamptz NOT NULL);
CREATE TABLE sms_threads (phone text PRIMARY KEY, step text NOT NULL, data jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL);
`];
export async function migrate(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS migrations (n int PRIMARY KEY)');
  const done = new Set((await db.q('SELECT n FROM migrations')).map(r => r.n));
  for (let i = 0; i < MIGRATIONS.length; i++) if (!done.has(i)) { await db.exec(MIGRATIONS[i]); await db.q('INSERT INTO migrations (n) VALUES ($1)', [i]); }
}
