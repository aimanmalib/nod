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
];
