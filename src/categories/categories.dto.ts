import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CategoryNameDto {
  @ApiProperty({ example: 'Mascotas', minLength: 1, maxLength: 40 })
  @IsString()
  @MinLength(1, { message: 'Escribe un nombre para la categoría' })
  @MaxLength(40, { message: 'El nombre puede tener hasta 40 caracteres' })
  name!: string;
}
