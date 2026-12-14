CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  name varchar(100) NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_room_name CHECK (
    name <> '' AND name = btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX ux_rooms_name ON rooms (lower(name));
--> statement-breakpoint
CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  room_id uuid NOT NULL CONSTRAINT fk_reservations_room REFERENCES rooms(id) ON DELETE RESTRICT,
  responsible_name varchar(150) NOT NULL,
  start_at timestamptz(3) NOT NULL,
  end_at timestamptz(3) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at timestamptz(3),
  CONSTRAINT ck_responsible CHECK (responsible_name ~ '[^[:space:]]'),
  CONSTRAINT ck_time_range CHECK (start_at < end_at),
  CONSTRAINT ck_state CHECK (
    (status = 'ACTIVE' AND cancelled_at IS NULL) OR
    (status = 'CANCELLED' AND cancelled_at IS NOT NULL)
  ),
  -- O limite superior aberto permite que a próxima reunião comece no mesmo instante.
  CONSTRAINT ex_room_period EXCLUDE USING gist (
    room_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&
  ) WHERE (status = 'ACTIVE')
);
--> statement-breakpoint
CREATE INDEX ix_reservations_room_start ON reservations (room_id, start_at, id);
--> statement-breakpoint
CREATE INDEX ix_reservations_start ON reservations (start_at, id);
