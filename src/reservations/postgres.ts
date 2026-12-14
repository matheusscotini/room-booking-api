import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { paginationWindow } from '../core';
import { Database } from '../database/connection';
import { reservations as table } from '../database/schema';
import { inserted, write } from '../database/write';
import { AgendaQuery, ReservationRepository } from './application';
import { NewReservation, Reservation } from './domain';

export class PostgresReservations implements ReservationRepository {
  constructor(private readonly db: Database) {}

  create(input: NewReservation) {
    return write(async () =>
      inserted<Reservation>(await this.db.insert(table).values(input).returning()),
    );
  }

  async find(id: string) {
    const [row] = await this.db.select().from(table).where(eq(table.id, id));
    return row;
  }

  async list(query: AgendaQuery) {
    const { take, offset } = paginationWindow(query);
    const { roomId, status, from, to } = query;
    return this.db
      .select()
      .from(table)
      .where(
        and(
          roomId ? eq(table.roomId, roomId) : undefined,
          status ? eq(table.status, status) : undefined,
          from ? gt(table.endAt, from) : undefined,
          to ? lt(table.startAt, to) : undefined,
        ),
      )
      .orderBy(table.startAt, table.id)
      .limit(take)
      .offset(offset);
  }

  async cancel(id: string) {
    const changed = await write(async () =>
      this.db
        .update(table)
        .set({ status: 'CANCELLED', cancelledAt: sql`CURRENT_TIMESTAMP` })
        .where(and(eq(table.id, id), eq(table.status, 'ACTIVE')))
        .returning({ id: table.id }),
    );

    if (changed.length) return 'cancelled' as const;
    // Cancelamento é terminal. Não há reativação nem exclusão física.
    return (await this.find(id)) ? ('already-cancelled' as const) : ('missing' as const);
  }
}
