import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { loadEnv } from '../config/env.js';
import { sessionCookieName } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginRateLimiter } from './login-rate-limiter.js';
import { Public } from './public.decorator.js';

export class LoginDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) username!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) password!: string;
}

export class SessionInfoDto {
  @ApiProperty() username!: string;
  @ApiProperty({
    description: 'Enviar en la cabecera X-CSRF-Token en POST/PATCH/DELETE',
  })
  csrfToken!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly limiter: LoginRateLimiter,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'login',
    summary: 'Iniciar sesión (cookie httpOnly)',
  })
  @ApiOkResponse({ type: SessionInfoDto })
  async login(
    @Body() dto: LoginDto,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionInfoDto> {
    this.limiter.assertAllowed(ip);
    try {
      const result = await this.auth.login(dto.username, dto.password);
      this.limiter.registerSuccess(ip);
      const env = loadEnv();
      res.cookie(sessionCookieName(), result.token, {
        httpOnly: true,
        secure: env.isProduction,
        sameSite: 'strict',
        path: '/',
        expires: result.expiresAt,
      });
      return { username: result.username, csrfToken: result.csrfToken };
    } catch (error) {
      this.limiter.registerFailure(ip);
      throw error;
    }
  }

  @Get('me')
  @ApiOperation({ operationId: 'getSession', summary: 'Sesión actual' })
  @ApiOkResponse({ type: SessionInfoDto })
  me(@Req() req: Request): SessionInfoDto {
    const a = req.auth!;
    return { username: a.username, csrfToken: a.csrfToken };
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ operationId: 'logout', summary: 'Cerrar sesión' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(req.auth!.sessionId);
    res.clearCookie(sessionCookieName(), {
      httpOnly: true,
      secure: loadEnv().isProduction,
      sameSite: 'strict',
      path: '/',
    });
  }
}
