import {
  Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Req, UseGuards,
} from '@nestjs/common';
import type { StudioDeviceCapabilitiesV1 } from '@secondplanet/shared-types';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { StudioAccess, StudioMeGuard, type StudioRequest } from './studio-access';
import { StudioDevicesService } from './studio-devices.service';

type WebRequest = Request & { user: { userId: string } };

@Controller()
export class StudioDevicesController {
  constructor(private readonly devices: StudioDevicesService, private readonly access: StudioAccess) {}

  @Get('studio/capabilities')
  @Header('Cache-Control', 'no-store')
  capabilities(): StudioDeviceCapabilitiesV1 {
    return this.access.capabilities();
  }

  @Get('studio/me')
  @UseGuards(StudioMeGuard)
  me(@Req() req: StudioRequest) {
    return req.studioSession;
  }

  @Get('auth/studio-devices')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  list(@Req() req: WebRequest) {
    return this.devices.list(req.user.userId);
  }

  @Delete('auth/studio-devices/:id')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@Req() req: WebRequest, @Param('id') id: string) {
    return this.devices.revoke(req.user.userId, id);
  }
}
