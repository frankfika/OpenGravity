import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

const key = z.string().trim().min(1).max(191);
const optionalKey = z.preprocess(value => value === '' ? undefined : value, key.optional());
const follow = z.enum(['pending', 'contacted', 'interested', 'declined']);
const segments = {
  all: Prisma.sql`1=1`,
  active: Prisma.sql`isActive=1`,
  cancelled: Prisma.sql`isActive=0`,
  returning: Prisma.sql`isReturning=1`,
  checked_in: Prisma.sql`checkedIn=1`,
  submitted: Prisma.sql`submitted=1`,
  unsubmitted: Prisma.sql`isActive=1 AND submitted=0`,
  winner: Prisma.sql`winner=1`,
  rejoined: Prisma.sql`rejoined=1`,
  converted: Prisma.sql`converted=1`,
  prospects: Prisma.sql`canFollowUp=1 AND followUp <> 'declined'`,
};
const querySchema = z.object({
  sourceId: optionalKey, targetId: optionalKey,
  search: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().positive().max(1000000).default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  channel: z.enum(['all', 'invited', 'direct']).default('all'),
  followUp: z.union([follow, z.literal('all')]).default('all'),
  segment: z.enum(Object.keys(segments) as [keyof typeof segments, ...(keyof typeof segments)[]]).default('all'),
}).strict();
const updateSchema = z.object({ sourceId: key, targetId: key, userId: key, status: follow }).strict();
const included = { published: true, registrationMode: 'internal', status: { not: 'cancelled' } } as const;
type EventInfo = { id: string; title: string; startDate: Date };
function validatePair(events: EventInfo[], sourceId?: string, targetId?: string) {
  const from = events.find(e => e.id === sourceId);
  const to = events.find(e => e.id === targetId);
  if (sourceId && !from) throw new BadRequestException('来源活动不在站内报名统计范围');
  if (targetId && (!from || !to || to.startDate <= from.startDate)) {
    throw new BadRequestException('请选择开始时间晚于来源活动的目标活动');
  }
}

type Count = bigint | number | Prisma.Decimal | null;
const metrics = ['total', 'active', 'cancelled', 'returning', 'checkedIn', 'submitted', 'winners',
  'rejoined', 'invited', 'converted', 'prospects', 'contacted', 'interested', 'declined'] as const;
type Row = {
  userId: string | null; name: string; email: string; registeredAt: Date; eventTitle: string;
  eventCount: Count; isActive: Count; checkedIn: Count; submitted: Count; winner: Count; invited: Count;
  rejoined: Count; isReturning: Count; converted: Count; followUp: string; canFollowUp: Count; matched: Count;
} & Record<`n_${typeof metrics[number]}`, Count>;

@Injectable()
export class HackathonAudienceService {
  constructor(private readonly db: PrismaService) {}

  async list(input: unknown) {
    const parsed = querySchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('请检查报名库筛选和分页条件');
    const { sourceId, targetId, channel, followUp, segment, page, limit, search } = parsed.data;
    if (!targetId && (followUp !== 'all' || segment === 'converted' || segment === 'prospects')) {
      throw new BadRequestException('分析回流和跟进前请先选择目标活动');
    }

    return this.db.$transaction(async tx => {
      const events = await tx.hackathon.findMany({
        where: included, select: { id: true, title: true, startDate: true },
        orderBy: [{ startDate: 'desc' }, { id: 'asc' }],
      });
      validatePair(events, sourceId, targetId);

      // MySQL 8. Aggregate per account before joining a target. Pre-aggregation prevents duplicate
      // invitations or multiple submissions from inflating any cohort. Do not load answers.
      const results = await tx.$queryRaw<Row[]>(Prisma.sql`
        WITH history AS (
          SELECT r.user_id, r.hackathon_id, r.registered_at, r.status,
            h.title, h.start_date, r.last_rejoined_at, r.status <> 'cancelled' AS valid,
            SUM(r.status <> 'cancelled') OVER (PARTITION BY r.user_id) AS eventCount,
            MIN(IF(r.status <> 'cancelled', h.start_date, NULL)) OVER (PARTITION BY r.user_id) AS firstStart,
            ROW_NUMBER() OVER (PARTITION BY r.user_id ORDER BY
              (r.status <> 'cancelled') DESC, r.registered_at DESC, r.hackathon_id) AS latest
          FROM hackathon_registrations r JOIN hackathons h ON h.id = r.hackathon_id
          WHERE r.deleted_at IS NULL AND h.published = 1 AND h.status <> 'cancelled' AND h.registration_mode = 'internal'
        ), attribution AS (
          SELECT hackathon_id, invitee_user_id AS user_id
          FROM hackathon_invitations
          WHERE status='accepted' AND invitee_user_id IS NOT NULL
            ${sourceId ? Prisma.sql`AND hackathon_id=${sourceId}` : Prisma.empty}
          GROUP BY hackathon_id, invitee_user_id
        ), delivered AS (
          SELECT hackathon_id, user_id, MAX(status='winner') AS winner
          FROM submissions
          WHERE deleted_at IS NULL AND status <> 'draft' AND user_id IS NOT NULL
            ${sourceId ? Prisma.sql`AND hackathon_id=${sourceId}` : Prisma.empty}
          GROUP BY hackathon_id, user_id
        ), people AS (
          SELECT r.user_id AS userId, MAX(r.valid) AS isActive, MAX(r.eventCount) AS eventCount,
            MAX(r.title) AS eventTitle, MAX(r.registered_at) AS registeredAt,
            MAX(r.valid AND r.firstStart < r.start_date) AS priorEvent,
            MAX(r.status='checked_in') AS checkedIn,
            MAX(r.valid AND r.last_rejoined_at IS NOT NULL) AS rejoined,
            MAX(r.valid AND i.user_id IS NOT NULL) AS invited,
            MAX(r.valid AND s.user_id IS NOT NULL) AS submitted,
            MAX(r.valid AND COALESCE(s.winner,0)) AS winner
          FROM history r
          LEFT JOIN attribution i ON i.hackathon_id=r.hackathon_id AND i.user_id=r.user_id
          LEFT JOIN delivered s ON s.hackathon_id=r.hackathon_id AND s.user_id=r.user_id
          ${sourceId ? Prisma.sql`WHERE r.hackathon_id=${sourceId}` : Prisma.empty}
          GROUP BY r.user_id
        ), cohort AS (
          SELECT p.userId, u.name, u.email, p.isActive, p.eventCount, p.checkedIn,
            p.rejoined, p.invited, p.submitted, p.winner,
            ${sourceId ? Prisma.sql`p.priorEvent` : Prisma.sql`p.eventCount > 1`} AS isReturning,
            ${sourceId ? Prisma.sql`p.eventTitle` : Prisma.sql`lastEvent.title`} AS eventTitle,
            ${sourceId ? Prisma.sql`p.registeredAt` : Prisma.sql`lastEvent.registered_at`} AS registeredAt,
            (p.isActive AND dest.status IS NOT NULL AND dest.status <> 'cancelled' AND dest.deleted_at IS NULL) AS converted,
            (p.isActive AND ${targetId ? 1 : 0}=1 AND dest.id IS NULL) AS canFollowUp,
            COALESCE(f.status,'pending') AS followUp
          FROM people p JOIN users u ON u.id=p.userId AND u.deleted_at IS NULL
          ${sourceId ? Prisma.empty : Prisma.sql`JOIN history lastEvent ON lastEvent.user_id=p.userId AND lastEvent.latest=1`}
          LEFT JOIN hackathon_registrations dest ON dest.user_id=p.userId AND dest.hackathon_id=${targetId ?? null}
          LEFT JOIN hackathon_follow_ups f ON f.user_id=p.userId AND f.hackathon_id=${targetId ?? null}
          ${channel === 'all' ? Prisma.empty : Prisma.sql`WHERE p.invited=${channel === 'invited' ? 1 : 0}`}
        ), totals AS (
          SELECT COUNT(*) AS n_total, SUM(isActive) AS n_active, SUM(NOT isActive) AS n_cancelled,
            SUM(isReturning) AS n_returning, SUM(checkedIn) AS n_checkedIn, SUM(submitted) AS n_submitted,
            SUM(winner) AS n_winners, SUM(rejoined) AS n_rejoined, SUM(invited) AS n_invited,
            SUM(converted) AS n_converted, SUM(canFollowUp AND followUp <> 'declined') AS n_prospects,
            SUM(isActive AND followUp='contacted') AS n_contacted,
            SUM(isActive AND followUp='interested') AS n_interested,
            SUM(isActive AND followUp='declined') AS n_declined
          FROM cohort
        ), filtered AS (
          SELECT * FROM cohort WHERE ${segments[segment]}
          ${followUp === 'all' ? Prisma.empty : Prisma.sql`AND isActive AND followUp=${followUp}`}
          ${followUp === 'pending' ? Prisma.sql`AND canFollowUp` : Prisma.empty}
          ${search ? Prisma.sql`AND (LOCATE(${search}, name)>0 OR LOCATE(${search}, email)>0)` : Prisma.empty}
        ), paged AS (
          SELECT * FROM filtered ORDER BY registeredAt DESC, userId ASC LIMIT ${limit} OFFSET ${(page - 1) * limit}
        )
        SELECT totals.*, (SELECT COUNT(*) FROM filtered) AS matched, paged.*
        FROM totals LEFT JOIN paged ON TRUE ORDER BY paged.registeredAt DESC, paged.userId ASC
      `);
      const summary = Object.fromEntries(metrics.map(k => [k, Number(results[0][`n_${k}`] ?? 0)]));
      const items = results.filter(r => r.userId).map(r => ({
        userId: r.userId, name: r.name, email: r.email, eventTitle: r.eventTitle, registeredAt: r.registeredAt,
        eventCount: Number(r.eventCount), active: !!Number(r.isActive), returning: !!Number(r.isReturning),
        checkedIn: !!Number(r.checkedIn), submitted: !!Number(r.submitted), winner: !!Number(r.winner),
        invited: !!Number(r.invited), rejoined: !!Number(r.rejoined), converted: !!Number(r.converted),
        canFollowUp: !!Number(r.canFollowUp), followUp: r.followUp,
      }));
      return { events, summary, items, page, limit, total: Number(results[0].matched) };
    });
  }

  async followUp(adminId: string, input: unknown) {
    if (!adminId) throw new UnauthorizedException();
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('跟进信息无效');
    const { sourceId, targetId, userId, status } = parsed.data;
    return this.db.$transaction(async tx => {
      const events = await tx.hackathon.findMany({
        where: { ...included, id: { in: [sourceId, targetId] } },
        select: { id: true, title: true, startDate: true },
      });
      validatePair(events, sourceId, targetId);
      const source = await tx.hackathonRegistration.findFirst({
        where: { userId, hackathonId: sourceId, deletedAt: null, status: { not: 'cancelled' }, user: { deletedAt: null } },
        select: { id: true },
      });
      if (!source) throw new ConflictException('该账号已不在来源活动有效报名名单中');
      const pair = { hackathonId: targetId, userId };
      const where = { hackathonId_userId: pair };
      const target = await tx.hackathonRegistration.findUnique({ where, select: { id: true } });
      if (target) throw new ConflictException('目标活动已有报名或取消记录，请刷新名单');
      const old = await tx.hackathonFollowUp.findUnique({ where });
      if (old?.status === status || (!old && status === 'pending')) return { status };
      const data = { status, updatedById: adminId };
      await tx.hackathonFollowUp.upsert({ where, create: { ...pair, ...data }, update: data });
      await tx.auditLog.create({ data: {
        userId: adminId, entity: 'hackathon', entityId: targetId, action: 'HACKATHON_FOLLOW_UP',
        details: JSON.stringify({ sourceId, userId, before: old?.status ?? 'pending', status }),
      } });
      return { status };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
