import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TopicsService } from './topics.service';

@Controller({ path: 'site/topics', version: '1' })
export class TopicsController {
  constructor(private readonly topics: TopicsService) {}

  @Get()
  list() {
    return this.topics.list();
  }

  @Get(':key/questions')
  @Throttle({ medium: { limit: 30, ttl: 60_000 } })
  questions(@Param('key') key: string) {
    return this.topics.questions(key);
  }

  @Post(':key/questions')
  @UseGuards(JwtAuthGuard)
  @Throttle({ medium: { limit: 5, ttl: 60_000 } })
  create(@Param('key') key: string, @Req() req: { user: { userId: string } }, @Body() body: unknown) {
    return this.topics.create(key, req.user.userId, body);
  }
}
