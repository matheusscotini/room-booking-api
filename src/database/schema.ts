import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const instant = (name: string) => timestamp(name, { precision: 3, withTimezone: true });
const primaryKey = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);

// O DDL completo, incluindo a exclusão parcial GiST, fica nas migrations SQL.
export const rooms = pgTable('rooms', {
  id: primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  createdAt: instant('created_at').notNull().defaultNow(),
});

export const reservations = pgTable('reservations', {
  id: primaryKey(),
  roomId: uuid('room_id')
    .notNull()
    .references(() => rooms.id),
  responsibleName: varchar('responsible_name', { length: 150 }).notNull(),
  startAt: instant('start_at').notNull(),
  endAt: instant('end_at').notNull(),
  status: varchar('status', { length: 20, enum: ['ACTIVE', 'CANCELLED'] })
    .notNull()
    .default('ACTIVE'),
  createdAt: instant('created_at').notNull().defaultNow(),
  cancelledAt: instant('cancelled_at'),
});
