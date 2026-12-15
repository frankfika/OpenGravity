import { Body, Controller, Header, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TopicPreviewService } from './topic-preview.service';

interface AuthRequest { user: { userId: string; role: UserRole } }

@Controller({ path: 'chat/topics/:key', version: '1' })
@UseGuards(JwtAuthGuard)
@Throttle({ medium: { limit: 5, ttl: 60_000 } })
export class TopicPreviewController {
  constructor(private readonly previews: TopicPreviewService) {}

  @Post('preview')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  preview(@Param('key') key: string, @Req() req: AuthRequest, @Body() body: unknown) {
    return this.previews.generate('private_explanation', key, req.user, body);
  }

  @Post('knowledge-draft')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  draft(@Param('key') key: string, @Req() req: AuthRequest, @Body() body: unknown) {
    return this.previews.generate('knowledge_draft', key, req.user, body);
  }
}
