import { eq, sql } from 'drizzle-orm';
import { Pagination, paginationWindow } from '../core';
import { Database } from '../database/connection';
import { rooms } from '../database/schema';
import { inserted, write } from '../database/write';
import { Room, RoomRepository } from './application';

export class PostgresRooms implements RoomRepository {
  constructor(private readonly db: Database) {}

  create(name: string) {
    return write(async () =>
      inserted<Room>(await this.db.insert(rooms).values({ name }).returning()),
    );
  }

  async find(id: string) {
    const [room] = await this.db.select().from(rooms).where(eq(rooms.id, id));
    return room;
  }

  async list(query: Pagination) {
    const { take, offset } = paginationWindow(query);
    return this.db
      .select()
      .from(rooms)
      .orderBy(sql`lower(${rooms.name})`, rooms.id)
      .limit(take)
      .offset(offset);
  }
}
