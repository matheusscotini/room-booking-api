import { BadRequestException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { normalizeName } from '../core';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  NotContains,
  Min,
  ValidateIf,
} from 'class-validator';

const decimal = () =>
  Transform(({ value }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN,
  );
const optional = () => ValidateIf((_, value) => value !== undefined);
const iso =
  /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const normalize = () =>
  Transform(({ value }) => (typeof value === 'string' ? normalizeName(value) : value));

export function parseInstant(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new BadRequestException('Data inválida.');
  return date;
}

export class PageQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 2147483647 })
  @decimal()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @decimal()
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export class CreateRoom {
  @ApiProperty({ example: 'Sala Executiva', maxLength: 100 })
  @normalize()
  @IsString()
  @Matches(/\S/)
  @NotContains('\u0000')
  @MaxLength(100)
  name!: string;
}

export class CreateReservation {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({ example: 'Ana', maxLength: 150 })
  @normalize()
  @IsString()
  @Matches(/\S/)
  @NotContains('\u0000')
  @MaxLength(150)
  responsibleName!: string;

  @ApiProperty({ format: 'date-time', example: '2030-03-15T10:00:00-03:00' })
  @IsISO8601({ strict: true })
  @Matches(iso)
  startAt!: string;

  @ApiProperty({ format: 'date-time', example: '2030-03-15T11:00:00-03:00' })
  @IsISO8601({ strict: true })
  @Matches(iso)
  endAt!: string;
}

export class AgendaFilters extends PageQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @optional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'CANCELLED'] })
  @optional()
  @IsIn(['ACTIVE', 'CANCELLED'])
  status?: 'ACTIVE' | 'CANCELLED';

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Inclui reservas que terminam após este instante.',
  })
  @optional()
  @IsISO8601({ strict: true })
  @Matches(iso)
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Inclui reservas que começam antes deste instante.',
  })
  @optional()
  @IsISO8601({ strict: true })
  @Matches(iso)
  to?: string;
}

export class CancelReservation {
  @ApiProperty({ enum: ['CANCELLED'] })
  @IsString()
  status!: string;
}
