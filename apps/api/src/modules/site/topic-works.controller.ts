import { Body, Controller, Get, Header, HttpCode, Param, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { IncomingMessage } from 'node:http';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TopicWorksService } from './topic-works.service';

interface AuthRequest { user: { userId: string } }

@Controller({ path: 'site/topics/:key/works', version: '1' })
@Throttle({ medium: { limit: 30, ttl: 60_000 } })
export class TopicWorksController {
  constructor(private readonly works: TopicWorksService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('key') key: string) {
    return this.works.publicWorks(key);
  }

  @Get('mine')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard)
  mine(@Param('key') key: string, @Req() req: AuthRequest) {
    return this.works.mine(key, req.user.userId);
  }

  @Get('receipts/:requestId')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  exactReceipt(@Param('key') key: string, @Param('requestId') requestId: string,
    @Req() req: AuthRequest & IncomingMessage) {
    // The normalized header seen by Passport can hide a second Authorization field.
    const credentials = req.headersDistinct.authorization;
    if (credentials?.length !== 1 || !/^Bearer[ \t]+[^\s,]+$/i.test(credentials[0])) {
      throw new UnauthorizedException();
    }
    return this.works.exactReceipt(key, req.user.userId, requestId);
  }

  @Get('help')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard)
  helpful(@Param('key') key: string, @Req() req: AuthRequest) {
    return this.works.helpful(key, req.user.userId);
  }

  @Get('review')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  queue(@Param('key') key: string) {
    return this.works.queue(key);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @Throttle({ medium: { limit: 10, ttl: 60_000 } })
  submit(@Param('key') key: string, @Req() req: AuthRequest, @Body() input: unknown) {
    return this.works.submit(key, req.user.userId, input);
  }

  @Post(':id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  review(@Param('key') key: string, @Param('id') id: string, @Req() req: AuthRequest, @Body() input: unknown) {
    return this.works.review(key, id, req.user.userId, input);
  }

  @Post(':id/takedown')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  takedown(@Param('key') key: string, @Param('id') id: string, @Req() req: AuthRequest, @Body() input: unknown) {
    return this.works.takedown(key, id, req.user.userId, input);
  }

  @Post(':id/help')
  @UseGuards(JwtAuthGuard)
  help(@Param('key') key: string, @Param('id') id: string, @Req() req: AuthRequest, @Body() input: unknown) {
    return this.works.help(key, id, req.user.userId, input);
  }
}
