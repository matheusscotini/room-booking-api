import {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { connect, DATABASE, Database } from './database/connection';
import { Rooms } from './rooms/application';
import { RoomsController } from './rooms/controller';
import { PostgresRooms } from './rooms/postgres';
import { Reservations } from './reservations/application';
import { ReservationsController } from './reservations/controller';
import { PostgresReservations } from './reservations/postgres';

@Injectable()
class ClosePool implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationShutdown() {
    await this.db.$client.end();
  }
}

@Module({
  providers: [{ provide: DATABASE, useFactory: () => connect() }, ClosePool],
  exports: [DATABASE],
})
class DatabaseModule {}

@Module({
  imports: [DatabaseModule],
  controllers: [RoomsController],
  providers: [
    {
      provide: Rooms,
      inject: [DATABASE],
      useFactory: (db: Database) => new Rooms(new PostgresRooms(db)),
    },
  ],
})
class RoomsModule {}

@Module({
  imports: [DatabaseModule],
  controllers: [ReservationsController],
  providers: [
    {
      provide: Reservations,
      inject: [DATABASE],
      useFactory: (db: Database) => new Reservations(new PostgresReservations(db)),
    },
  ],
})
class ReservationsModule {}

@ApiExcludeController()
@Controller('health')
class HealthController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('live')
  live() {
    return { status: 'up' };
  }

  @Get('ready')
  async ready() {
    try {
      await this.db.$client.query('SELECT 1 FROM reservations LIMIT 0');
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@Module({
  imports: [DatabaseModule, RoomsModule, ReservationsModule],
  controllers: [HealthController],
})
export class AppModule {}
