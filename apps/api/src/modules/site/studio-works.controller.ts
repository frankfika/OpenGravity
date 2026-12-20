import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { StudioWorksGuard, type StudioRequest } from '../auth/studio-access';
import { TopicWorksService } from './topic-works.service';

@Controller({ path: 'studio/topics/:key/works', version: '1' })
@UseGuards(StudioWorksGuard)
@Throttle({ medium: { limit: 30, ttl: 60_000 } })
export class StudioWorksController {
  constructor(private readonly works: TopicWorksService) {}

  @Get('mine')
  mine(@Param('key') key: string, @Req() req: StudioRequest) {
    return this.works.mine(key, req.studioSession.userId);
  }

  @Get('receipts/:requestId')
  exactReceipt(@Param('key') key: string, @Param('requestId') requestId: string, @Req() req: StudioRequest) {
    return this.works.exactReceipt(key, req.studioSession.userId, requestId);
  }

  @Post()
  @Throttle({ medium: { limit: 10, ttl: 60_000 } })
  submit(@Param('key') key: string, @Req() req: StudioRequest, @Body() input: unknown) {
    return this.works.submit(key, req.studioSession.userId, input);
  }
}
