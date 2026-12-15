import api from '../lib/api';
import type {
  Hackathon,
  HackathonListItem,
  HackathonWithDetails,
  HackathonRegistration,
  Submission,
  Announcement,
  CreateHackathonRequest,
  UpdateHackathonRequest,
  CreateSubmissionRequest,
  UpdateSubmissionRequest,
  CreateAnnouncementRequest,
  RegisterHackathonRequest,
  HackathonRegistrationList,
  HackathonRegistrationSummary,
  HackathonInvitationSummary,
  MyHackathonRegistration,
  SubmissionStatus,
} from '@secondplanet/shared-types';

const PREFIX = '/api/v1/hackathons';

/** 黑客松评委(judges 表) —— 评审权限按 userId 关联登录账号 */
export interface HackathonJudge {
  id: string;
  hackathonId: string;
  userId?: string | null;
  name: string;
  title?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  orderIndex: number;
  role: string;
}

export interface CreateJudgeRequest {
  name: string;
  /** 评委登录账号 userId —— 填了才能以该账号身份评审作品 */
  userId?: string;
  title?: string;
  avatarUrl?: string;
  bio?: string;
  orderIndex?: number;
  role?: 'judge' | 'advisor' | 'host';
}

export interface JudgeSubmissionRequest {
  score: number;
  feedback?: string;
  status?: SubmissionStatus;
}

export interface HackathonInviterStatistics {
  inviter: { id: string; name: string; email: string };
  registeredCount: number;
  cancelledCount: number;
  rewardedCount: number;
  awardedPoints: number;
  registrations: Array<{
    userId: string;
    name: string;
    email: string;
    status: string;
    registeredAt: string;
  }>;
}

export interface HackathonInvitationItem {
  id: string;
  hackathonId: string;
  inviterId: string;
  inviteeEmail?: string | null;
  inviteeName?: string | null;
  inviteeUserId?: string | null;
  inviteeKey?: string | null;
  token: string;
  message?: string | null;
  status: 'pending' | 'accepted' | 'revoked';
  rewardPointsAwarded?: number;
  rewardedAt?: string | null;
  acceptedAt?: string | null;
  createdAt: string;
  inviter?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  };
  inviteeUser?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  } | null;
}

export interface HackathonInvitationPreview {
  id: string;
  token: string;
  status: 'pending' | 'accepted' | 'revoked';
  message?: string | null;
  inviteeName?: string | null;
  createdAt: string;
  hackathon: {
    id: string;
    title: string;
    status: string;
    startDate: string;
    endDate: string;
    location?: string | null;
    allowInvitations?: boolean;
    inviteRewardEnabled?: boolean;
    inviteRewardPoints?: number;
    inviteRewardText?: string | null;
  };
  inviter: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  };
}

export interface ReceivedHackathonInvitation extends HackathonInvitationPreview {
  hackathon: HackathonInvitationPreview['hackathon'] & {
    bannerUrl?: string | null;
  };
}

export const hackathonsApi = {
  getAll: async (params?: {
    status?: string;
    search?: string;
    includeUnpublished?: boolean;
    page?: number;
  }): Promise<HackathonListItem[]> => {
    const { data } = await api.get(PREFIX, { params });
    return data;
  },

  getById: async (
    id: string,
    params?: { includeUnpublished?: boolean },
  ): Promise<HackathonWithDetails> => {
    const { data } = await api.get(`${PREFIX}/${id}`, { params });
    return data;
  },

  create: async (payload: CreateHackathonRequest): Promise<Hackathon> => {
    const { data } = await api.post(PREFIX, payload);
    return data;
  },

  update: async (id: string, payload: UpdateHackathonRequest): Promise<Hackathon> => {
    const { data } = await api.patch(`${PREFIX}/${id}`, payload);
    return data;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`${PREFIX}/${id}`);
    return data;
  },

  register: async (
    id: string,
    payload: RegisterHackathonRequest = { answers: {} },
  ): Promise<HackathonRegistration> => {
    const { data } = await api.post(`${PREFIX}/${id}/register`, payload);
    return data;
  },

  cancelRegistration: async (id: string): Promise<HackathonRegistration> => {
    const { data } = await api.post(`${PREFIX}/${id}/cancel`);
    return data;
  },

  getMyRegistration: async (id: string): Promise<HackathonRegistration | null> => {
    const { data } = await api.get(`${PREFIX}/${id}/my-registration`);
    return data;
  },

  getRegistrations: async (
    id: string,
    params?: { search?: string; page?: number; limit?: number },
  ): Promise<HackathonRegistrationList> => {
    const { data } = await api.get(`${PREFIX}/${id}/registrations`, { params });
    return data;
  },

  /**
   * 报名统计概览 —— 后台「报名人员」面板展示真实总数用。
   * 分页接口的 items.length 只是当前页条数(默认 limit=20), 直接拿它当总数
   * 会在报名超过 20 人时与前台「N 人已报名」对不上。
   */
  getRegistrationSummary: async (id: string): Promise<HackathonRegistrationSummary> => {
    const { data } = await api.get(`${PREFIX}/${id}/registrations/summary`);
    return data;
  },

  /**
   * 报名名单 CSV 导出 —— 后端返回 text/csv(带 UTF-8 BOM), 前端直接存成文件。
   * 不引入 xlsx/papaparse 之类的额外依赖, 用原生 Blob 下载。
   */
  exportRegistrationsCsv: async (
    id: string,
    params?: { search?: string; status?: 'registered' | 'checked_in' | 'cancelled' | 'active' },
  ): Promise<Blob> => {
    // 全量导出（报名表答案 + 邀请人回填）在大活动上会超过 axios 默认的 10s，
    // 之前的表现是「导出失败，请重试」且看不到原因。导出类请求单独放宽到 120s。
    const { data } = await api.get(`${PREFIX}/${id}/registrations/export`, {
      responseType: 'blob',
      params,
      timeout: 120_000,
    });
    return data;
  },

  /** 管理员报名操作：签到 / 代取消 */
  updateRegistration: async (
    id: string,
    registrationId: string,
    action: 'check_in' | 'cancel',
  ) => {
    const { data } = await api.patch(`${PREFIX}/${id}/registrations/${registrationId}`, { action });
    return data;
  },

  getInvitationStatistics: async (id: string): Promise<HackathonInviterStatistics[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/invitations/statistics`);
    return data;
  },

  /** 邀请统计概览 —— 已接受/待接受/邀请人数/已发积分 */
  getInvitationSummary: async (
    id: string,
    scope: 'mine' | 'all' = 'all',
  ): Promise<HackathonInvitationSummary> => {
    const { data } = await api.get(`${PREFIX}/${id}/invitations/summary`, { params: { scope } });
    return data;
  },

  getRegistrationAttachmentUrl: async (
    id: string,
    registrationId: string,
    fieldId: string,
  ): Promise<{ downloadUrl: string }> => {
    const { data } = await api.get(
      `${PREFIX}/${id}/registrations/${registrationId}/attachments/${encodeURIComponent(fieldId)}`,
    );
    return data;
  },

  getAnnouncements: async (id: string): Promise<Announcement[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/announcements`);
    return data;
  },

  createAnnouncement: async (id: string, payload: CreateAnnouncementRequest): Promise<Announcement> => {
    const { data } = await api.post(`${PREFIX}/${id}/announcements`, payload);
    return data;
  },

  updateAnnouncement: async (id: string, announcementId: string, payload: CreateAnnouncementRequest): Promise<Announcement> => {
    const { data } = await api.patch(`${PREFIX}/${id}/announcements/${announcementId}`, payload);
    return data;
  },

  getMySubmissions: async (id: string): Promise<Submission[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions`);
    return data;
  },

  listSubmissions: async (
    id: string,
    params: { search?: string; status?: SubmissionStatus; page: number; limit: number },
  ): Promise<{ items: Submission[]; total: number }> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/page`, { params });
    return data;
  },

  exportSubmissionsCsv: async (
    id: string,
    params: { search?: string; status?: SubmissionStatus },
  ): Promise<Blob> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/export`, {
      responseType: 'blob', params, timeout: 120_000,
    });
    return data;
  },

  getAllSubmissions: async (id: string): Promise<Submission[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/all`);
    return data;
  },

  createSubmission: async (id: string, payload: CreateSubmissionRequest): Promise<Submission> => {
    const { data } = await api.post(`${PREFIX}/${id}/submissions`, payload);
    return data;
  },

  updateSubmission: async (
    id: string,
    submissionId: string,
    payload: UpdateSubmissionRequest,
  ): Promise<Submission> => {
    const { data } = await api.patch(`${PREFIX}/${id}/submissions/${submissionId}`, payload);
    return data;
  },

  getSubmissionAttachmentUrl: async (
    id: string,
    submissionId: string,
    index: number,
  ): Promise<{ downloadUrl: string }> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/${submissionId}/attachments/${index}`);
    return data;
  },

  // ===== 评审链路(P1-3 / P1-4): 评委名单 + 作品评审 =====

  listJudges: async (id: string): Promise<HackathonJudge[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/judges`);
    return data;
  },

  createJudge: async (id: string, payload: CreateJudgeRequest): Promise<HackathonJudge> => {
    const { data } = await api.post(`${PREFIX}/${id}/judges`, payload);
    return data;
  },

  updateJudge: async (
    id: string,
    judgeId: string,
    payload: Partial<CreateJudgeRequest>,
  ): Promise<HackathonJudge> => {
    const { data } = await api.patch(`${PREFIX}/${id}/judges/${judgeId}`, payload);
    return data;
  },

  removeJudge: async (id: string, judgeId: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`${PREFIX}/${id}/judges/${judgeId}`);
    return data;
  },

  judgeSubmission: async (
    id: string,
    submissionId: string,
    payload: JudgeSubmissionRequest,
  ): Promise<Submission> => {
    const { data } = await api.post(
      `${PREFIX}/${id}/submissions/${submissionId}/judge`,
      payload,
    );
    return data;
  },

  createInvitation: async (
    id: string,
    payload: { message?: string } = {},
  ): Promise<HackathonInvitationItem> => {
    const { data } = await api.post(`${PREFIX}/${id}/invitations`, payload);
    return data;
  },

  listInvitations: async (
    id: string,
    scope: 'mine' | 'all' = 'mine',
  ): Promise<HackathonInvitationItem[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/invitations`, { params: { scope } });
    return data;
  },

  revokeInvitation: async (id: string, invitationId: string): Promise<HackathonInvitationItem> => {
    const { data } = await api.delete(`${PREFIX}/${id}/invitations/${invitationId}`);
    return data;
  },

  getInvitationByToken: async (token: string): Promise<HackathonInvitationPreview> => {
    const { data } = await api.get(`${PREFIX}/invitations/token/${encodeURIComponent(token)}`);
    return data;
  },

  getMyReceivedInvitations: async (): Promise<ReceivedHackathonInvitation[]> => {
    const { data } = await api.get(`${PREFIX}/invitations/mine`);
    return data;
  },

  /** 我报名的黑客松(后端已过滤已取消/软删, 并按报名时间倒序) */
  getMyRegistrations: async (): Promise<MyHackathonRegistration[]> => {
    const { data } = await api.get(`${PREFIX}/registrations/mine`);
    return data;
  },
};
