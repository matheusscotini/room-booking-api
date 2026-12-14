import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CreateRoom, PageQuery } from '../http/dto';
import { Problems, RoomPage, RoomView } from '../http/docs';
import { Rooms } from './application';

@ApiTags('Salas')
@Controller('api/v1/rooms')
export class RoomsController {
  constructor(private readonly rooms: Rooms) {}

  @Post()
  @ApiCreatedResponse({ type: RoomView })
  @Problems(400, 409, 413, 415)
  async create(@Body() input: CreateRoom, @Res({ passthrough: true }) res: Response) {
    const room = await this.rooms.create(input.name);
    res.location('/api/v1/rooms/' + room.id);
    return room;
  }

  @Get()
  @ApiOkResponse({ type: RoomPage })
  @Problems(400)
  list(@Query() query: PageQuery) {
    return this.rooms.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: RoomView })
  @Problems(400, 404)
  find(@Param('id', ParseUUIDPipe) id: string) {
    return this.rooms.find(id);
  }
}
