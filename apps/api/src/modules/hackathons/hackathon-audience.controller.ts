import { Body, Controller, Get, Header, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { HackathonAudienceService } from './hackathon-audience.service';

@Controller({ path: 'admin/hackathon-audience', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class HackathonAudienceController {
  constructor(private readonly audience: HackathonAudienceService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Query() query: unknown) {
    return this.audience.list(query);
  }

  @Patch('follow-up')
  followUp(@Req() request: { user: { userId: string } }, @Body() body: unknown) {
    return this.audience.followUp(request.user.userId, body);
  }
}
