import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiResponse } from '@nestjs/swagger';

export class RoomView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class ReservationView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) roomId!: string;
  @ApiProperty() responsibleName!: string;
  @ApiProperty({ format: 'date-time' }) startAt!: string;
  @ApiProperty({ format: 'date-time' }) endAt!: string;
  @ApiProperty({ enum: ['ACTIVE', 'CANCELLED'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) cancelledAt!: string | null;
}

class PaginationView {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() hasNext!: boolean;
}

export class RoomPage {
  @ApiProperty({ type: [RoomView] }) data!: RoomView[];
  @ApiProperty() pagination!: PaginationView;
}

export class ReservationPage {
  @ApiProperty({ type: [ReservationView] }) data!: ReservationView[];
  @ApiProperty() pagination!: PaginationView;
}

const descriptions: Record<number, string> = {
  400: 'Campos inválidos',
  404: 'Recurso inexistente',
  409: 'Nome ou horário ocupado',
  413: 'Corpo muito grande',
  415: 'Formato incompatível',
  422: 'Regra de negócio violada',
  500: 'Falha interna',
  503: 'Indisponibilidade temporária',
};

export function Problems(...codes: number[]) {
  return applyDecorators(
    ...[...codes, 500, 503].map((status) =>
      ApiResponse({
        status,
        description: descriptions[status],
        content: {
          'application/problem+json': {
            schema: {
              type: 'object',
              required: ['type', 'status', 'code', 'title', 'detail', 'requestId'],
              properties: {
                status: { type: 'integer', example: status },
                type: { type: 'string' },
                code: { type: 'string' },
                title: { type: 'string' },
                detail: { type: 'string' },
                requestId: { type: 'string', format: 'uuid' },
                errors: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      field: { type: 'string' },
                      message: { type: 'string' },
                      reasons: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ),
  );
}
