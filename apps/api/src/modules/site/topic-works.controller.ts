import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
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
  list(@Param('key') key: string) {
    return this.works.publicWorks(key);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  mine(@Param('key') key: string, @Req() req: AuthRequest) {
    return this.works.mine(key, req.user.userId);
  }

  @Get('help')
  @UseGuards(JwtAuthGuard)
  helpful(@Param('key') key: string, @Req() req: AuthRequest) {
    return this.works.helpful(key, req.user.userId);
  }

  @Get('review')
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

  @Post(':id/help')
  @UseGuards(JwtAuthGuard)
  help(@Param('key') key: string, @Param('id') id: string, @Req() req: AuthRequest, @Body() input: unknown) {
    return this.works.help(key, id, req.user.userId, input);
  }
}
