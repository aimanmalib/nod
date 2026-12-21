// The schema of the one SQLite file (D-N08), as numbered steps. A step runs once and is recorded in schema_migrations.
// Rules: only CREATE ... IF NOT EXISTS, ALTER TABLE ... ADD COLUMN and data fixes. Never drop a table and never rebuild one:
// in SQLite a rebuild silently deletes child rows. tests/unit/db.test.ts fails if a step drops a table.

export type Migration = { id: number; name: string; sql: string };

export const migrations: Migration[] = [
  {
    id: 1,
    name: "property_system",
    sql: `
      CREATE TABLE IF NOT EXISTS rooms (
        number TEXT PRIMARY KEY,
        type   TEXT NOT NULL,
        clean  INTEGER NOT NULL DEFAULT 1,
        issue  TEXT
      );
      CREATE TABLE IF NOT EXISTS bookings (
        code          TEXT PRIMARY KEY,
        guest_name    TEXT NOT NULL,
        last_name     TEXT NOT NULL,
        lang          TEXT NOT NULL,
        room          TEXT NOT NULL REFERENCES rooms(number),
        check_in      TEXT NOT NULL,
        nights        INTEGER NOT NULL CHECK (nights > 0),
        checkout_time TEXT,
        status        TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'checked_out', 'cancelled'))
      );
      CREATE INDEX IF NOT EXISTS bookings_room ON bookings(room);
      CREATE TABLE IF NOT EXISTS waivers (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_code TEXT NOT NULL REFERENCES bookings(code),
        fee          TEXT NOT NULL,
        amount       REAL NOT NULL,
        at           TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS payments (
        id           TEXT PRIMARY KEY,
        booking_code TEXT NOT NULL REFERENCES bookings(code),
        kind         TEXT NOT NULL CHECK (kind IN ('charge', 'refund')),
        amount       REAL NOT NULL CHECK (amount >= 0),
        currency     TEXT NOT NULL,
        purpose      TEXT NOT NULL,
        status       TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS payments_booking ON payments(booking_code);
    `,
  },
  {
    id: 2,
    name: "event_log",
    sql: `
      CREATE TABLE IF NOT EXISTS events (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        at           TEXT NOT NULL,
        kind         TEXT NOT NULL,
        booking_code TEXT,
        ref          TEXT,
        data         TEXT NOT NULL DEFAULT '{}'
      );
      CREATE INDEX IF NOT EXISTS events_at ON events(at);
    `,
  },
  {
    id: 3,
    name: "escalations",
    sql: `
      CREATE TABLE IF NOT EXISTS escalations (
        id           TEXT PRIMARY KEY,
        type         TEXT NOT NULL,
        priority     TEXT NOT NULL CHECK (priority IN ('P0', 'P1', 'P2', 'P3')),
        state        TEXT NOT NULL,
        outcome      TEXT,
        dedupe_key   TEXT NOT NULL,
        booking_code TEXT,
        guest_lang   TEXT NOT NULL DEFAULT 'en',
        guest_text   TEXT NOT NULL DEFAULT '',
        ask_en       TEXT NOT NULL DEFAULT '',
        tried        TEXT NOT NULL DEFAULT '',
        fields       TEXT NOT NULL DEFAULT '{}',
        decision     TEXT NOT NULL DEFAULT '{}',
        fast_clock   INTEGER NOT NULL DEFAULT 0,
        missing      TEXT NOT NULL DEFAULT '[]',
        ladder_step  INTEGER NOT NULL DEFAULT 0,
        sent_at      TEXT,
        next_due_at  TEXT,
        choice       TEXT,
        decided_at   TEXT,
        decided_by   TEXT,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS escalations_due ON escalations(next_due_at);
      CREATE INDEX IF NOT EXISTS escalations_open ON escalations(state, dedupe_key);
      CREATE TABLE IF NOT EXISTS link_uses (
        nonce         TEXT PRIMARY KEY,
        escalation_id TEXT NOT NULL REFERENCES escalations(id),
        manager_id    TEXT NOT NULL,
        used_at       TEXT NOT NULL
      );
    `,
  },
  {
    id: 4,
    name: "learned_answers",
    sql: `
      CREATE TABLE IF NOT EXISTS learned_answers (
        id            TEXT PRIMARY KEY,
        question_en   TEXT NOT NULL,
        question_norm TEXT NOT NULL,
        answer_en     TEXT NOT NULL,
        topic         TEXT,
        escalation_id TEXT,
        taught_by     TEXT NOT NULL,
        created_at    TEXT NOT NULL,
        revoked_at    TEXT,
        revoked_by    TEXT
      );
      CREATE INDEX IF NOT EXISTS learned_answers_active ON learned_answers(revoked_at);
    `,
  },
  {
    id: 5,
    name: "followup_outbox",
    // What a fired ladder step asks n8n to send (D-N16). No phone number: the recipient is a manager id or the escalation whose
    // guest it is, and the number is looked up when n8n reads the step (D-N11).
    sql: `
      CREATE TABLE IF NOT EXISTS followup_outbox (
        id             TEXT PRIMARY KEY,
        escalation_id  TEXT NOT NULL REFERENCES escalations(id),
        action         TEXT NOT NULL,
        kind           TEXT NOT NULL CHECK (kind IN ('template', 'call')),
        recipient_kind TEXT NOT NULL CHECK (recipient_kind IN ('manager', 'guest')),
        recipient_id   TEXT NOT NULL,
        template_name  TEXT,
        params         TEXT NOT NULL DEFAULT '[]',
        created_at     TEXT NOT NULL,
        acked_at       TEXT,
        ack_status     TEXT CHECK (ack_status IN ('sent', 'failed')),
        ack_detail     TEXT
      );
      CREATE INDEX IF NOT EXISTS followup_outbox_open ON followup_outbox(acked_at, created_at);
    `,
  },
  {
    id: 6,
    name: "csat_surveys",
    // One satisfaction question per closed request (PRD §3.2 G-c, src/csat). sent_at is set before the template goes out, so a
    // restart in the middle never asks twice. No phone number: the guest's number is looked up in memory at send time (D-N11).
    sql: `
      CREATE TABLE IF NOT EXISTS csat_surveys (
        escalation_id TEXT PRIMARY KEY REFERENCES escalations(id),
        booking_code  TEXT,
        guest_lang    TEXT NOT NULL,
        due_at        TEXT NOT NULL,
        sent_at       TEXT,
        send_status   TEXT CHECK (send_status IN ('sent', 'failed', 'skipped')),
        send_detail   TEXT,
        score         INTEGER CHECK (score BETWEEN 1 AND 5),
        scored_at     TEXT,
        created_at    TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS csat_surveys_due ON csat_surveys(sent_at, due_at);
    `,
  },
  {
    id: 7,
    name: "function_calls",
    // One row per API function call from the Kipps agent: which function, the HTTP status and the result word. No guest text and
    // no phone number. The live run reader (src/live, docs/LIVE-RUN.md) compares these rows with the conversation in Kipps.
    sql: `
      CREATE TABLE IF NOT EXISTS function_calls (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        at           TEXT NOT NULL,
        fn           TEXT NOT NULL,
        status       INTEGER NOT NULL,
        result       TEXT,
        booking_code TEXT
      );
      CREATE INDEX IF NOT EXISTS function_calls_at ON function_calls(at);
    `,
  },
  {
    id: 8,
    name: "fix_checks",
    // The «Is it working now?» question after an approved fix (JG8, D34, src/fixcheck): same first columns as csat_surveys, then
    // the guest's Yes / No and the request it reopened. No phone number and no guest text.
    sql: `
      CREATE TABLE IF NOT EXISTS fix_checks (
        escalation_id TEXT PRIMARY KEY REFERENCES escalations(id),
        booking_code  TEXT,
        guest_lang    TEXT NOT NULL,
        due_at        TEXT NOT NULL,
        sent_at       TEXT,
        send_status   TEXT CHECK (send_status IN ('sent', 'failed', 'skipped')),
        send_detail   TEXT,
        answer        TEXT CHECK (answer IN ('yes', 'no')),
        answered_at   TEXT,
        reopened_id   TEXT,
        created_at    TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS fix_checks_due ON fix_checks(sent_at, due_at);
    `,
  },
  {
    id: 9,
    name: "function_calls_sender",
    // Spike S1 (JG4, D36): did the sender's WhatsApp number reach the function? Only a class is kept: 'none' (no phone
    // parameter), 'manager' (it matched state/managers.json) or 'other'. Never the number.
    sql: `ALTER TABLE function_calls ADD COLUMN sender TEXT CHECK (sender IN ('none', 'manager', 'other'));`,
  },
  {
    id: 10,
    name: "watch_seen",
    // Guest messages the monitor already judged (J20, D51, src/watch): a salted sha256 of number + message time, what it found
    // and the request it opened, so each message is acted on once across restarts. No number and no guest text.
    sql: `
      CREATE TABLE IF NOT EXISTS watch_seen (
        key           TEXT PRIMARY KEY,
        at            TEXT NOT NULL,
        why           TEXT NOT NULL,
        escalation_id TEXT,
        created_at    TEXT NOT NULL
      );
    `,
  },
  {
    id: 11,
    name: "function_calls_sender_from",
    // Where the sender's number came from (D53, src/kipps/session.ts): param, body:<path>, query:<name>, header:<name> or none,
    // and the names (never values) of the body keys, query parameters and matching headers of the request.
    sql: `
      ALTER TABLE function_calls ADD COLUMN sender_from TEXT;
      ALTER TABLE function_calls ADD COLUMN request_keys TEXT;
    `,
  },
  {
    id: 12,
    name: "function_calls_ms",
    // How long Nod took to answer each call, in milliseconds (W3a, D55): Kipps asks for function answers under 5 seconds, and the
    // live run reader prints the median, p95 and the count over the limit in config/live-run.json function_ms_limit.
    sql: `ALTER TABLE function_calls ADD COLUMN ms INTEGER;`,
  },
  {
    id: 13,
    name: "function_calls_answered",
    // The request whose decision a call's answer carried to the guest (X2a, D80): the live run reader counts guest_answered only
    // on a call that names the same request. A plain ADD COLUMN: no table is rebuilt, no row is lost.
    sql: `ALTER TABLE function_calls ADD COLUMN answered TEXT;`,
  },
  {
    id: 14,
    name: "guest_phones",
    // The guest's number per open request (Z9, D92, src/kipps/phonebook.ts), so a restart in the middle of a request still lets
    // the decision reach the guest and the contact reach `decided` / `closed`. A new table only: nothing existing is rebuilt.
    // The retention purge deletes every row; a deleted request takes its number with it.
    sql: `
      CREATE TABLE IF NOT EXISTS guest_phones (
        escalation_id TEXT PRIMARY KEY REFERENCES escalations(id) ON DELETE CASCADE,
        phone         TEXT NOT NULL,
        created_at    TEXT NOT NULL
      );
    `,
  },
  {
    id: 15,
    name: "reply_codes",
    // Wrong codes per request for decide_request (Q3, D100, src/escalation/reply-code.ts): after decide_reply.wrong_max wrong
    // codes the request takes no more codes. A used code sits in link_uses like a used link. A new table only.
    sql: `
      CREATE TABLE IF NOT EXISTS reply_codes (
        escalation_id TEXT PRIMARY KEY REFERENCES escalations(id) ON DELETE CASCADE,
        wrong         INTEGER NOT NULL DEFAULT 0,
        updated_at    TEXT NOT NULL
      );
    `,
  },
];
