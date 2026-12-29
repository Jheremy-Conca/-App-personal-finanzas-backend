import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Equals, IsObject } from 'class-validator';
import type { Response } from 'express';
import { todayInLima } from '../common/dates.js';
import {
  BackupService,
  CSV_DATASETS,
  type CsvDataset,
} from './backup.service.js';

export class RestoreDto {
  @ApiProperty({
    example: 'RESTAURAR',
    description: 'Confirmación explícita: esto reemplaza todos los datos',
  })
  @Equals('RESTAURAR', {
    message: 'Falta la confirmación explícita (confirm: "RESTAURAR")',
  })
  confirm!: string;
  @ApiProperty({
    description: 'El contenido del archivo JSON exportado',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  backup!: Record<string, unknown>;
}

export class RestoreResultDto {
  funds!: number;
  movements!: number;
  plans!: number;
  goals!: number;
  loans!: number;
  categories!: number;
  receivables!: number;
}

@ApiTags('backup')
@Controller()
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('export/json')
  @ApiOperation({
    operationId: 'exportJson',
    summary:
      'Descarga todo (sin usuario ni contraseña) en un JSON para respaldo',
  })
  @ApiProduces('application/json')
  async exportJson(@Res() res: Response): Promise<void> {
    const data = await this.backup.exportJson();
    res.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="finanzas-respaldo-${todayInLima()}.json"`,
      'Cache-Control': 'no-store',
    });
    res.send(JSON.stringify(data, null, 2));
  }

  @Get('export/csv/:dataset')
  @ApiOperation({
    operationId: 'exportCsv',
    summary: 'Descarga un CSV: movimientos, fondos, metas, plan o prestamo',
  })
  @ApiProduces('text/csv')
  async exportCsv(
    @Param(
      'dataset',
      new ParseEnumPipe(CSV_DATASETS, {
        exceptionFactory: () =>
          new BadRequestException('Conjunto de datos desconocido'),
      }),
    )
    dataset: CsvDataset,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.backup.exportCsv(dataset);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="finanzas-${dataset}-${todayInLima()}.csv"`,
      'Cache-Control': 'no-store',
    });
    res.send(csv);
  }

  @Post('import/json')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'restoreJson',
    summary:
      'Restaura desde el JSON exportado. REEMPLAZA todos los datos actuales (todo o nada).',
  })
  @ApiOkResponse({ type: RestoreResultDto })
  restore(@Body() dto: RestoreDto): Promise<RestoreResultDto> {
    return this.backup.restore(dto.backup);
  }
}
