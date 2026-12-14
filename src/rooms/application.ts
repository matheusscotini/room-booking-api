import { BookingError, Pagination, requiredName, toPage } from '../core';

export interface Room {
  id: string;
  name: string;
  createdAt: Date;
}

export interface RoomRepository {
  create(name: string): Promise<Room>;
  find(id: string): Promise<Room | undefined>;
  list(query: Pagination): Promise<Room[]>;
}

export class Rooms {
  constructor(private readonly rooms: RoomRepository) {}

  create(name: string) {
    return this.rooms.create(requiredName(name, 100));
  }

  async find(id: string) {
    const room = await this.rooms.find(id);
    if (!room) throw new BookingError('ROOM_NOT_FOUND');
    return room;
  }

  async list(query: Pagination) {
    return toPage(await this.rooms.list(query), query);
  }
}
