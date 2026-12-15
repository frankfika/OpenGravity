import api from './api';

export type AudienceSegment =
  | 'all'
  | 'active'
  | 'cancelled'
  | 'returning'
  | 'checked_in'
  | 'submitted'
  | 'unsubmitted'
  | 'winner'
  | 'rejoined'
  | 'converted'
  | 'prospects';

export type AudienceChannel = 'all' | 'invited' | 'direct';

export type AudienceFollowUpStatus =
  | 'pending'
  | 'contacted'
  | 'interested'
  | 'declined';

export type AudienceFollowUpFilter = 'all' | AudienceFollowUpStatus;

export interface AudienceEventOption {
  id: string;
  title: string;
  startDate: string;
}

export interface AudienceSummary {
  total: number;
  active: number;
  cancelled: number;
  returning: number;
  checkedIn: number;
  submitted: number;
  winners: number;
  rejoined: number;
  invited: number;
  converted: number;
  prospects: number;
  contacted: number;
  interested: number;
  declined: number;
}

export interface AudienceItem {
  userId: string;
  name: string;
  email: string;
  eventCount: number;
  registeredAt: string;
  eventTitle: string;
  active: boolean;
  checkedIn: boolean;
  submitted: boolean;
  winner: boolean;
  rejoined: boolean;
  invited: boolean;
  returning: boolean;
  converted: boolean;
  followUp: AudienceFollowUpStatus;
  canFollowUp: boolean;
}

export interface HackathonAudienceResponse {
  events: AudienceEventOption[];
  summary: AudienceSummary;
  items: AudienceItem[];
  total: number;
  page: number;
  limit: number;
}

export interface GetHackathonAudienceParams {
  sourceId?: string;
  targetId?: string;
  search?: string;
  segment?: AudienceSegment;
  channel?: AudienceChannel;
  followUp?: AudienceFollowUpFilter;
  page?: number;
  limit?: number;
}

export interface UpdateAudienceFollowUpRequest {
  sourceId: string;
  targetId: string;
  userId: string;
  status: AudienceFollowUpStatus;
}

export interface UpdateAudienceFollowUpResponse {
  status: AudienceFollowUpStatus;
}

const AUDIENCE_PREFIX = '/api/v1/admin/hackathon-audience';

export const hackathonAudienceApi = {
  getAudience: async (
    params: GetHackathonAudienceParams = {},
  ): Promise<HackathonAudienceResponse> => {
    const query: Record<string, string | number> = {
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    };

    const sourceId = params.sourceId?.trim();
    const targetId = params.targetId?.trim();
    const search = params.search?.trim();

    if (sourceId) {
      query.sourceId = sourceId;
      if (targetId) {
        query.targetId = targetId;
      }
    }
    if (search) {
      query.search = search;
    }
    if (params.segment && params.segment !== 'all') {
      query.segment = params.segment;
    }
    if (params.channel && params.channel !== 'all') {
      query.channel = params.channel;
    }
    if (sourceId && targetId && params.followUp && params.followUp !== 'all') {
      query.followUp = params.followUp;
    }

    const { data } = await api.get<HackathonAudienceResponse>(AUDIENCE_PREFIX, {
      params: query,
    });
    return data;
  },

  updateFollowUp: async (
    payload: UpdateAudienceFollowUpRequest,
  ): Promise<UpdateAudienceFollowUpResponse> => {
    const { data } = await api.patch<UpdateAudienceFollowUpResponse>(
      `${AUDIENCE_PREFIX}/follow-up`,
      payload,
    );
    return data;
  },
};
