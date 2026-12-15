import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  ParseIntPipe,
  UseGuards,
  Request,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { HackathonsService } from './hackathons.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole, HackathonStatus } from '@prisma/client';
import {
  CreateHackathonDto,
  UpdateHackathonDto,
  CreateSubmissionDto,
  UpdateSubmissionDto,
  CreateAnnouncementDto,
  CreateSponsorDto,
  UpdateSponsorDto,
  RegisterHackathonDto,
  ListRegistrationsDto,
  ListSubmissionsDto,
  UpdateRegistrationDto,
  CreateHackathonInvitationDto,
  JudgeSubmissionDto,
  CreateJudgeDto,
  UpdateJudgeDto,
} from './hackathons.dto';

@ApiTags('hackathons')
@Controller({ path: 'hackathons', version: '1' })
export class HackathonsController {
  constructor(private readonly hackathonsService: HackathonsService) {}

  private getUserId(req: any): string | undefined {
    return req?.user?.userId;
  }

  private isAdmin(req: any): boolean {
    return req?.user?.role === UserRole.admin;
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: '获取黑客松列表' })
  @ApiQuery({ name: 'status', required: false, enum: HackathonStatus })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'includeUnpublished', required: false, description: '仅管理员有效：连同已下架/已取消活动一起返回' })
  @ApiQuery({ name: 'page', required: false, description: '后台活动分页，每页 20 场，额外返回一条用于判断是否还有下一页' })
  async findAll(
    @Query('status') status?: HackathonStatus,
    @Query('search') search?: string,
    @Query('includeUnpublished') includeUnpublished?: string,
    @Request() req?: any,
    @Query('page') page?: string,
  ) {
    const admin = includeUnpublished === 'true' && this.isAdmin(req);
    if (admin && page !== undefined && (typeof page !== 'string' || !/^[1-9]\d{0,6}$/.test(page))) {
      throw new BadRequestException('页码无效');
    }
    return this.hackathonsService.findAll({
      ...(admin && page ? { adminPage: Number(page) } : {}),
      status,
      search,
      userId: req ? this.getUserId(req) : undefined,
      includeUnpublished: includeUnpublished === 'true' && this.isAdmin(req),
    });
  }

  @Get('invitations/mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户收到的黑客松邀请' })
  async listMyReceivedInvitations(@Request() req: any) {
    return this.hackathonsService.listMyReceivedInvitations(this.getUserId(req)!);
  }

  @Get('invitations/token/:token')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: '通过邀请令牌查看邀请信息' })
  async getInvitationByToken(@Param('token') token: string) {
    return this.hackathonsService.getInvitationByToken(token);
  }

  @Get('registrations/mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取我报名的黑客松' })
  async listMyRegistrations(@Request() req: any) {
    return this.hackathonsService.listMyRegistrations(this.getUserId(req)!);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: '获取黑客松详情' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiQuery({ name: 'includeUnpublished', required: false, description: '仅管理员有效：已下架活动也返回' })
  async findOne(
    @Param('id') id: string,
    @Query('includeUnpublished') includeUnpublished?: string,
    @Request() req?: any,
  ) {
    return this.hackathonsService.findOne(
      id,
      this.getUserId(req),
      includeUnpublished === 'true' && this.isAdmin(req),
    );
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建黑客松（管理员）' })
  async create(@Body() dto: CreateHackathonDto, @Request() req: any) {
    return this.hackathonsService.create(dto, this.getUserId(req)!);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新黑客松（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateHackathonDto,
  ) {
    return this.hackathonsService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除黑客松（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async delete(@Param('id') id: string) {
    return this.hackathonsService.delete(id);
  }

  // 报名
  @Post(':id/register')
  @UseGuards(JwtAuthGuard)
  @Throttle({ short: { limit: 2, ttl: 1000 }, medium: { limit: 20, ttl: 60000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: '报名黑客松' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async register(
    @Param('id') id: string,
    @Body() dto: RegisterHackathonDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.register(
      this.getUserId(req)!,
      id,
      dto.answers,
      dto.inviteToken,
    );
  }

  @Get(':id/invitations')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取黑客松邀请列表' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async listInvitations(
    @Param('id') id: string,
    @Query('scope') scope?: string,
    @Request() req?: any,
  ) {
    return this.hackathonsService.listInvitations(
      id,
      this.getUserId(req)!,
      this.isAdmin(req),
      scope,
    );
  }

  @Get(':id/invitations/statistics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '按邀请人汇总报名及历史积分发放（管理员）' })
  async getInvitationStatistics(@Param('id') id: string) {
    return this.hackathonsService.getInvitationStatistics(id);
  }

  @Get(':id/invitations/summary')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取黑客松邀请统计（已接受/待接受/邀请人数/已发积分）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async getInvitationSummary(
    @Param('id') id: string,
    @Query('scope') scope?: string,
    @Request() req?: any,
  ) {
    return this.hackathonsService.getInvitationSummary(
      id,
      this.getUserId(req)!,
      this.isAdmin(req),
      scope,
    );
  }

  @Post(':id/invitations')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '生成黑客松专属邀请链接' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async createInvitation(
    @Param('id') id: string,
    @Body() dto: CreateHackathonInvitationDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.createInvitation(
      this.getUserId(req)!,
      id,
      dto,
      this.isAdmin(req),
    );
  }

  @Delete(':id/invitations/:invitationId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '撤销黑客松邀请' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'invitationId', description: '邀请ID' })
  async revokeInvitation(
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
    @Request() req: any,
  ) {
    return this.hackathonsService.revokeInvitation(
      id,
      invitationId,
      this.getUserId(req)!,
      this.isAdmin(req),
    );
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '取消报名' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async cancelRegistration(@Param('id') id: string, @Request() req: any) {
    return this.hackathonsService.cancelRegistration(this.getUserId(req)!, id);
  }

  @Get(':id/my-registration')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户报名状态' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async getMyRegistration(@Param('id') id: string, @Request() req: any) {
    return this.hackathonsService.getMyRegistration(this.getUserId(req)!, id);
  }

  @Get(':id/registrations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '报名审核列表（管理员）' })
  async listRegistrations(@Param('id') id: string, @Query() query: ListRegistrationsDto) {
    return this.hackathonsService.listRegistrations(id, query);
  }

  @Get(':id/registrations/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '导出报名名单 CSV（管理员）：含报名表答案与邀请人，可按当前筛选导出' })
  async exportRegistrations(
    @Param('id') id: string,
    @Query() query: ListRegistrationsDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csv = await this.hackathonsService.exportRegistrationsCsv(id, query);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="registrations-${encodeURIComponent(id)}.csv"`,
    });
    return csv;
  }

  @Patch(':id/registrations/:registrationId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '报名操作（管理员）：签到 / 代取消' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'registrationId', description: '报名记录ID' })
  async updateRegistration(
    @Param('id') id: string,
    @Param('registrationId') registrationId: string,
    @Body() dto: UpdateRegistrationDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.updateRegistrationByAdmin(
      id,
      registrationId,
      dto.action,
      this.getUserId(req)!,
    );
  }

  @Get(':id/registrations/summary')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '报名统计概览（管理员）：总数、有效报名和已取消' })
  async getRegistrationSummary(@Param('id') id: string) {
    return this.hackathonsService.getRegistrationSummary(id);
  }

  @Get(':id/registrations/:registrationId/attachments/:fieldId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取报名附件下载地址' })
  async getRegistrationAttachment(
    @Param('id') id: string,
    @Param('registrationId') registrationId: string,
    @Param('fieldId') fieldId: string,
    @Request() req: any,
  ) {
    return this.hackathonsService.getRegistrationAttachmentUrl(req.user, id, registrationId, fieldId);
  }

  // 公告
  @Get(':id/announcements')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: '获取黑客松公告' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async getAnnouncements(@Param('id') id: string, @Request() req: any) {
    return this.hackathonsService.getAnnouncements(id, this.isAdmin(req));
  }

  @Post(':id/announcements')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '发布公告（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async createAnnouncement(
    @Param('id') id: string,
    @Body() dto: CreateAnnouncementDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.createAnnouncement(
      id,
      dto,
      this.getUserId(req)!,
    );
  }

  @Patch(':id/announcements/:announcementId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '编辑赛事公告（管理员）' })
  updateAnnouncement(
    @Param('id') id: string,
    @Param('announcementId') announcementId: string,
    @Body() dto: CreateAnnouncementDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.updateAnnouncement(id, announcementId, dto, this.getUserId(req)!);
  }

  // 作品
  @Get(':id/submissions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取我的作品' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async getMySubmissions(@Param('id') id: string, @Request() req: any) {
    return this.hackathonsService.getMySubmissions(this.getUserId(req)!, id);
  }

  @Get(':id/submissions/all')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有作品（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async getAllSubmissions(@Param('id') id: string) {
    return this.hackathonsService.getAllSubmissions(id);
  }

  @Get(':id/submissions/page')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '分页检索参赛作品（管理员）' })
  async listSubmissions(@Param('id') id: string, @Query() query: ListSubmissionsDto) {
    return this.hackathonsService.listSubmissions(id, query);
  }

  @Get(':id/submissions/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '按筛选条件导出全部匹配作品（管理员）' })
  async exportSubmissions(
    @Param('id') id: string,
    @Query() query: ListSubmissionsDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csv = await this.hackathonsService.exportSubmissionsCsv(id, query);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="submissions-${encodeURIComponent(id)}.csv"`,
    });
    return csv;
  }

  @Post(':id/submissions')
  @UseGuards(JwtAuthGuard)
  @Throttle({ short: { limit: 2, ttl: 1000 }, medium: { limit: 20, ttl: 60000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建作品' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async createSubmission(
    @Param('id') id: string,
    @Body() dto: CreateSubmissionDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.createSubmission(this.getUserId(req)!, id, dto);
  }

  // ==========================================================================
  // 具名限流覆盖情况(high-frequency 写入口,不能只靠全局兜底):
  //   POST /hackathons/:id/register、POST /hackathons/:id/submissions  ← 本文件
  //   POST /orders/                                                   ← orders.controller.ts
  //   POST /learning-projects/                                        ← learning-projects.controller.ts
  //   POST /progress/lessons/:lessonId/complete                       ← progress.controller.ts
  // ==========================================================================

  @Patch(':id/submissions/:submissionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新作品' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'submissionId', description: '作品ID' })
  async updateSubmission(
    @Param('id') id: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: UpdateSubmissionDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.updateSubmission(
      this.getUserId(req)!,
      id,
      submissionId,
      dto,
    );
  }

  // P1-3: 评审链路此前只有 service 没有路由, 黑客松证书永远签不出来。
  // 权限由 service 判定(该活动的评委 / admin), 路由层只要求登录。
  @Post(':id/submissions/:submissionId/judge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '评审作品（该活动评委 / 管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'submissionId', description: '作品ID' })
  async judgeSubmission(
    @Param('id') id: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: JudgeSubmissionDto,
    @Request() req: any,
  ) {
    return this.hackathonsService.judgeSubmission(
      id,
      submissionId,
      dto,
      this.getUserId(req),
      req?.user?.role,
    );
  }

  @Get(':id/submissions/:submissionId/attachments/:index')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取作品附件下载地址' })
  async getSubmissionAttachment(
    @Param('id') id: string,
    @Param('submissionId') submissionId: string,
    @Param('index', ParseIntPipe) index: number,
    @Request() req: any,
  ) {
    return this.hackathonsService.getSubmissionAttachmentUrl(req.user, id, submissionId, index);
  }

  // ==================== Judges CRUD ====================
  //
  // P1-3: 评委名单此前只有 service 没有路由 → judges.userId 写不进去 →
  // assertCanJudge 永远认不出评委 → 评审链路断在第一步。
  //
  // P0-01: 写操作(新增/更新/删除评委)收窄为 admin-only。
  // 此前"本活动评委"也能改评委名单 → 任意评委可把自己/他人绑成评委,
  // 配合"自评"路径即可自封 winner。现在评委只剩只读权限(listJudges)。

  @Get(':id/judges')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '列出黑客松评委（管理员 / 该活动评委）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async listJudges(@Param('id') id: string, @Request() req: any) {
    await this.assertCanManageJudges(id, req);
    return this.hackathonsService.listJudges(id);
  }

  @Post(':id/judges')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '新增评委（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async addJudge(
    @Param('id') id: string,
    @Body() body: CreateJudgeDto,
    @Request() req: any,
  ) {
    this.assertAdminOnly(req);
    return this.hackathonsService.addJudge(id, body);
  }

  @Patch(':id/judges/:judgeId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新评委（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'judgeId', description: '评委ID' })
  async updateJudge(
    @Param('id') id: string,
    @Param('judgeId') judgeId: string,
    @Body() body: UpdateJudgeDto,
    @Request() req: any,
  ) {
    this.assertAdminOnly(req);
    return this.hackathonsService.updateJudge(id, judgeId, body);
  }

  @Delete(':id/judges/:judgeId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除评委（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'judgeId', description: '评委ID' })
  async removeJudge(
    @Param('id') id: string,
    @Param('judgeId') judgeId: string,
    @Request() req: any,
  ) {
    this.assertAdminOnly(req);
    return this.hackathonsService.removeJudge(id, judgeId);
  }

  /**
   * 评委名单**读取**权限: admin 或该活动的评委(judges.userId == 当前用户)。
   * 拿不到身份一律拒绝(fail-closed)。
   */
  private async assertCanManageJudges(hackathonId: string, req: any) {
    if (this.isAdmin(req)) return;
    const userId = this.getUserId(req);
    if (!userId) {
      throw new ForbiddenException('缺少登录身份, 无法管理评委名单');
    }
    const judges = await this.hackathonsService.listJudges(hackathonId);
    const isJudge = (judges ?? []).some((judge: any) => judge?.userId === userId);
    if (!isJudge) {
      throw new ForbiddenException('只有该活动的评委或管理员可以管理评委名单');
    }
  }

  /**
   * P0-01: 评委名单的**写**操作仅限管理员。
   * 路由上已挂 RolesGuard + @Roles(admin), 这里再兜一层, 保证 service
   * 不会在"评委也能改名单"的口径下被误用。
   */
  private assertAdminOnly(req: any) {
    if (!this.isAdmin(req)) {
      throw new ForbiddenException('只有管理员可以管理评委名单');
    }
  }

  // ==================== Sponsors CRUD ====================

  @Get(':id/sponsors')
  @ApiOperation({ summary: '列出黑客松赞助商' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async listSponsors(@Param('id') id: string) {
    return this.hackathonsService.listSponsors(id);
  }

  @Post(':id/sponsors')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '新增赞助商（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  async addSponsor(@Param('id') id: string, @Body() body: CreateSponsorDto) {
    return this.hackathonsService.addSponsor(id, body);
  }

  @Patch(':id/sponsors/:sponsorId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新赞助商（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'sponsorId', description: '赞助商ID' })
  async updateSponsor(
    @Param('id') id: string,
    @Param('sponsorId') sponsorId: string,
    @Body() body: UpdateSponsorDto,
  ) {
    return this.hackathonsService.updateSponsor(id, sponsorId, body);
  }

  @Delete(':id/sponsors/:sponsorId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除赞助商（管理员）' })
  @ApiParam({ name: 'id', description: '黑客松ID' })
  @ApiParam({ name: 'sponsorId', description: '赞助商ID' })
  async removeSponsor(@Param('id') id: string, @Param('sponsorId') sponsorId: string) {
    return this.hackathonsService.removeSponsor(id, sponsorId);
  }
}
