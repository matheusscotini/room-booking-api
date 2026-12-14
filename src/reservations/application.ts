import { BookingError, Pagination, toPage } from '../core';
import { checkPeriod, newReservation, NewReservation, Reservation } from './domain';

export interface AgendaQuery extends Pagination {
  roomId?: string;
  status?: Reservation['status'];
  from?: Date;
  to?: Date;
}

export interface ReservationRepository {
  create(input: NewReservation): Promise<Reservation>;
  find(id: string): Promise<Reservation | undefined>;
  list(query: AgendaQuery): Promise<Reservation[]>;
  cancel(id: string): Promise<'cancelled' | 'already-cancelled' | 'missing'>;
}

export class Reservations {
  constructor(private readonly reservations: ReservationRepository) {}

  create(input: NewReservation) {
    return this.reservations.create(newReservation(input));
  }

  async find(id: string) {
    const reservation = await this.reservations.find(id);
    if (!reservation) throw new BookingError('RESERVATION_NOT_FOUND');
    return reservation;
  }

  async list(query: AgendaQuery) {
    if (query.from && query.to) checkPeriod(query.from, query.to);
    return toPage(await this.reservations.list(query), query);
  }

  async cancel(id: string, status: string) {
    if (status !== 'CANCELLED') throw new BookingError('INVALID_STATUS_CHANGE');
    if ((await this.reservations.cancel(id)) === 'missing') {
      throw new BookingError('RESERVATION_NOT_FOUND');
    }
  }
}
