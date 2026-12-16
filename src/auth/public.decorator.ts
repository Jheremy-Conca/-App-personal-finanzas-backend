import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** Marca un endpoint como accesible sin sesión (solo login y health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
