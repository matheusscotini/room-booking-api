import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AgendaFilters, CancelReservation, CreateReservation, parseInstant } from '../http/dto';
import { Problems, ReservationPage, ReservationView } from '../http/docs';
import { Reservations } from './application';

@ApiTags('Reservas')
@Controller('api/v1/reservations')
export class ReservationsController {
  constructor(private readonly reservations: Reservations) {}

  @Post()
  @ApiOperation({ summary: 'Reservar uma sala. O horário de término fica livre.' })
  @ApiCreatedResponse({ type: ReservationView })
  @Problems(400, 404, 409, 413, 415, 422)
  async create(@Body() input: CreateReservation, @Res({ passthrough: true }) res: Response) {
    const reservation = await this.reservations.create({
      roomId: input.roomId,
      responsibleName: input.responsibleName,
      startAt: parseInstant(input.startAt),
      endAt: parseInstant(input.endAt),
    });
    res.location('/api/v1/reservations/' + reservation.id);
    return reservation;
  }

  @Get()
  @ApiOkResponse({ type: ReservationPage })
  @Problems(400, 422)
  list(@Query() query: AgendaFilters) {
    return this.reservations.list({
      ...query,
      from: query.from ? parseInstant(query.from) : undefined,
      to: query.to ? parseInstant(query.to) : undefined,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: ReservationView })
  @Problems(400, 404)
  find(@Param('id', ParseUUIDPipe) id: string) {
    return this.reservations.find(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cancelar. Repetir mantém a data do primeiro cancelamento.' })
  @ApiConsumes('application/merge-patch+json', 'application/json')
  @HttpCode(204)
  @ApiNoContentResponse()
  @Problems(400, 404, 413, 415, 422)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() input: CancelReservation) {
    return this.reservations.cancel(id, input.status);
  }
}
