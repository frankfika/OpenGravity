import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  topicKey, topicReview, topicScene, topicSubmission, type StudioWorkReceiptV1, type TopicSubmission, type TopicWork,
} from '@secondplanet/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { TopicsService } from './topics.service';

const playback = z.array(topicScene).min(1).max(20);
const id = z.string().uuid().regex(/^[0-9a-f-]+$/);
const receiptRequestId = z.string().length(36).uuid();
const feedback = z.object({ version: z.number().int().positive().max(2147483647), helpful: z.boolean() }).strict();
const takedownBody = z.object({ version: feedback.shape.version, reason: z.string().trim().min(1).max(500) }).strict();
const include = { source: { select: { byline: true, takenDownAt: true } } } as const;
type Version = Prisma.TopicWorkVersionGetPayload<{ include: typeof include }>;
type Binding = Awaited<ReturnType<TopicsService['forWorks']>>;
const conflict = () => new ConflictException('作品基线已变化，请保留草稿并刷新核对最新版本');
const mismatch = () => new ConflictException('话题与原仓库不一致，已停止读写');
const identity = (workId: string, version: number) => ({ workId_version: { workId, version } });

// Acquire the same work row used by review before the transaction's first snapshot read.
async function lockWork(tx: Prisma.TransactionClient, key: string, workId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM topic_works WHERE id = ${workId} AND topic_key = ${key} FOR UPDATE
  `;
  return rows.length === 1;
}

function receipt(topicKey: string, row: Version): TopicWork {
  const result = playback.safeParse(row.scenes);
  return {
    topicKey, workId: row.workId, version: row.version, title: row.title, byline: row.byline,
    scenes: result.success ? result.data : [],
    questionNumbers: z.array(z.number().int().positive()).parse(row.questionNumbers),
    status: z.enum(['pending', 'returned', 'failed', 'published']).parse(row.status),
    allowRemix: row.allowRemix,
    ...(row.status !== 'published' && row.reviewNote ? { reviewNote: row.reviewNote } : {}),
    ...(row.sourceWorkId && row.sourceVersion && row.source?.takenDownAt === null ? {
      derivedFrom: { topicKey, workId: row.sourceWorkId, version: row.sourceVersion },
      sourceByline: row.source.byline,
    } : {}),
  };
}

@Injectable()
export class TopicWorksService {
  constructor(private readonly db: PrismaService, private readonly topics: TopicsService) {}

  private async binding(key: string): Promise<Binding> {
    const topic = await this.topics.forWorks(key);
    const stored = await this.db.topicSpace.findUnique({ where: { key } });
    if (stored && (stored.key !== key || stored.repository !== topic.repository ||
        stored.createdAtMs !== BigInt(topic.createdAtMs))) {
      throw mismatch();
    }
    return topic;
  }

  // Publication and latest submission have separate pointers. A revision never hides a live version.
  private async list(key: string, view: 'public' | 'mine' | 'review', authorId?: string) {
    await this.binding(key);
    const works = await this.db.topicWork.findMany({
      where: { topicKey: key, authorId, ...(view === 'public' ? { publishedVersion: { not: null } } : {}) },
      select: { id: true, latestVersion: true, publishedVersion: true },
    });
    if (!works.length) return [];
    const versions = await this.db.topicWorkVersion.findMany({
      where: {
        OR: works.map(w => ({ workId: w.id, version: view === 'public' ? w.publishedVersion! : w.latestVersion })),
        ...(view === 'public' ? { status: 'published', publishedAt: { not: null }, takenDownAt: null } : {}),
        ...(view === 'review' ? { status: { in: ['pending', 'failed'] } } : {}),
      },
      include, orderBy: [{ createdAt: 'desc' }, { workId: 'asc' }],
    });
    return versions.map(r => receipt(key, r)).filter(r => view !== 'public' || r.scenes.length);
  }

  publicWorks(key: string): Promise<TopicWork[]> { return this.list(key, 'public'); }

  mine(key: string, authorId: string) {
    if (!authorId) throw new UnauthorizedException();
    return this.list(key, 'mine', authorId);
  }

  queue(key: string) { return this.list(key, 'review'); }

  async exactReceipt(key: string, authorId: string, requestId: string): Promise<StudioWorkReceiptV1> {
    if (!authorId) throw new UnauthorizedException();
    if (!topicKey.safeParse(key).success || !receiptRequestId.safeParse(requestId).success) {
      throw new BadRequestException('话题或投稿请求编号格式无效');
    }
    try {
      await this.binding(key);
      const row = await this.db.topicWorkVersion.findFirst({
        where: { authorId, requestId, work: { topicKey: key, authorId } },
        select: {
          workId: true, version: true, requestId: true, createdAt: true, authorId: true,
          work: { select: { topicKey: true, authorId: true } },
        },
      });
      // MySQL may match case (or accent) aliases. Only the exact stored identifiers acknowledge delivery.
      if (!row || row.requestId !== requestId || row.authorId !== authorId ||
          row.work.authorId !== authorId || row.work.topicKey !== key) {
        throw new NotFoundException('未查到投稿回执');
      }
      return {
        protocolVersion: 1, topicKey: row.work.topicKey, requestId: row.requestId,
        workId: row.workId, version: row.version, submittedAt: row.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Raw persistence errors can contain query arguments. Keep them out of the exception logger.
      throw new ServiceUnavailableException('暂时无法查询投稿回执');
    }
  }

  private async replay(authorId: string, requestId: string, fingerprint: string, key: string) {
    const prior = await this.db.topicWorkVersion.findUnique({
      where: { authorId_requestId: { authorId, requestId } }, include,
    });
    if (!prior) return null;
    if (prior.authorId !== authorId || prior.requestId !== requestId || prior.fingerprint !== fingerprint) {
      throw new ConflictException('该请求编号已用于不同的投稿');
    }
    return receipt(key, prior);
  }

  async submit(key: string, authorId: string, raw: unknown): Promise<TopicWork> {
    if (!authorId) throw new UnauthorizedException();
    const parsed = topicSubmission.safeParse(raw);
    if (!parsed.success) throw new BadRequestException('请确认公开范围、作品署名及每个场景的内容');
    const input = parsed.data;
    const { workId, requestId, baseVersion, derivedFrom, questionNumbers } = input;
    if (!id.safeParse(workId).success || (derivedFrom && (derivedFrom.topicKey !== key ||
        derivedFrom.workId === workId || !id.safeParse(derivedFrom.workId).success))) {
      throw new BadRequestException('作品编号或改编来源不正确');
    }
    const topic = await this.binding(key);
    const fingerprint = createHash('sha256').update(JSON.stringify([key, input])).digest('hex');
    const replay = () => this.replay(authorId, requestId, fingerprint, key);
    const prior = await replay();
    if (prior) return prior;
    if (topic.workSubmissionsPaused) {
      throw new ForbiddenException({ code: 'WORK_SUBMISSIONS_PAUSED', message: '这个话题已暂停投稿' });
    }

    // No Scion network calls inside the SQL transaction. A standalone work never creates an Issue.
    if (questionNumbers.length) {
      const { questions } = await this.topics.readQuestions(topic);
      const known = new Set(questions.map(q => q.number));
      if (questionNumbers.some(n => !known.has(n))) throw new BadRequestException('请从当前话题的问题中选择');
    }

    try {
      return await this.db.$transaction(async tx => {
        await tx.topicSpace.createMany({
          data: [{ key, repository: topic.repository, createdAtMs: BigInt(topic.createdAtMs) }],
          skipDuplicates: true,
        });
        await this.checkSource(tx, key, input);
        const space = await tx.topicSpace.findUnique({ where: { key } });
        if (!space || space.key !== key || space.repository !== topic.repository ||
            space.createdAtMs !== BigInt(topic.createdAtMs)) throw mismatch();
        const version = baseVersion + 1;
        if (!baseVersion) {
          await tx.topicWork.create({ data: { id: workId, topicKey: key, authorId, latestVersion: version } });
        } else {
          const claimed = await tx.topicWork.updateMany({
            where: { id: workId, authorId, topicKey: key, latestVersion: baseVersion },
            data: { latestVersion: version },
          });
          if (!claimed.count) throw conflict();
          const previous = await tx.topicWorkVersion.findUniqueOrThrow({ where: identity(workId, baseVersion) });
          if (previous.sourceWorkId !== (derivedFrom?.workId ?? null) ||
              previous.sourceVersion !== (derivedFrom?.version ?? null)) {
            throw new BadRequestException('修改作品时必须保留原始改编来源');
          }
        }
        const row = await tx.topicWorkVersion.create({
          data: {
            workId, version, authorId, requestId, fingerprint, title: input.title, byline: input.byline,
            scenes: input.scenes, questionNumbers, allowRemix: input.allowRemix,
            sourceWorkId: derivedFrom?.workId, sourceVersion: derivedFrom?.version,
          }, include,
        });
        return receipt(key, row);
      });
    } catch (e) {
      if (e instanceof ConflictException ||
          (e instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(e.code))) {
        const saved = await replay();
        if (saved) return saved;
        if (e instanceof ConflictException) throw e;
        throw conflict();
      }
      throw e;
    }
  }

  private async checkSource(tx: Prisma.TransactionClient, key: string, input: TopicSubmission) {
    if (!input.derivedFrom) return;
    const { workId, version } = input.derivedFrom;
    const source = await lockWork(tx, key, workId) && await tx.topicWorkVersion.findFirst({
      where: { workId, version, work: { topicKey: key }, status: 'published',
        publishedAt: { not: null }, takenDownAt: null, allowRemix: true },
      select: { workId: true },
    });
    if (!source) throw new ForbiddenException('只能改编同话题内已发布且允许改编的作品');
  }

  async review(key: string, workId: string, reviewerId: string, raw: unknown): Promise<TopicWork> {
    if (!reviewerId) throw new UnauthorizedException();
    const parsed = topicReview.safeParse(raw);
    if (!parsed.success || !id.safeParse(workId).success) throw new BadRequestException('请确认审稿版本和退回原因');
    const { version, decision, note } = parsed.data;
    await this.binding(key);
    return this.db.$transaction(async tx => {
      // Take the same row lock used for a new submission. A stale review must not publish a newer draft.
      const locked = await tx.topicWork.updateMany({
        where: { id: workId, topicKey: key, latestVersion: version },
        data: { latestVersion: version },
      });
      if (!locked.count) throw conflict();
      const where = identity(workId, version);
      const row = await tx.topicWorkVersion.findUnique({ where, include });
      if (!row) throw new NotFoundException();
      if (row.authorId === reviewerId) throw new ForbiddenException('不能审核自己的作品');
      if (row.status === 'published' || row.status === 'returned') {
        if (row.reviewerId === reviewerId && row.status === (decision === 'publish' ? 'published' : 'returned')
          && (row.reviewNote ?? '') === note) return receipt(key, row);
        throw conflict();
      }
      // The player consumes immutable, validated text scenes directly. No scripts or arbitrary URLs.
      const playable = playback.safeParse(row.scenes).success;
      const status = decision === 'return' ? 'returned' : playable ? 'published' : 'failed';
      const updated = await tx.topicWorkVersion.update({
        where,
        data: {
          status, reviewerId, reviewNote: status === 'failed' ? '场景校验失败，请修改后重新投稿' : note,
          publishedAt: status === 'published' ? new Date() : null,
        }, include,
      });
      if (status === 'published') {
        await tx.topicWork.update({ where: { id: workId }, data: { publishedVersion: version } });
        await tx.notification.create({ data: {
          userId: row.authorId, type: 'announcement', title: '话题作品已发布',
          body: '《' + row.title + '》第 ' + version + ' 版已发布。', linkUrl: '/labs/topics/' + key,
        } });
      }
      return receipt(key, updated);
    });
  }

  async takedown(key: string, workId: string, actorId: string, raw: unknown): Promise<void> {
    if (!actorId) throw new UnauthorizedException();
    const parsed = takedownBody.safeParse(raw);
    if (!parsed.success || !id.safeParse(workId).success) throw new BadRequestException('请确认下架版本和原因');
    const { version, reason } = parsed.data;
    await this.binding(key);
    await this.db.$transaction(async tx => {
      if (!await lockWork(tx, key, workId)) throw new NotFoundException('未找到已发布版本');
      const where = identity(workId, version);
      const row = await tx.topicWorkVersion.findUnique({
        where, select: { status: true, publishedAt: true, takenDownAt: true },
      });
      if (row?.status !== 'published' || !row.publishedAt) throw new NotFoundException('未找到已发布版本');
      if (row.takenDownAt) return;
      await tx.topicWorkVersion.update({ where, data: { takenDownAt: new Date() } });
      await tx.topicWork.updateMany({
        where: { id: workId, topicKey: key, publishedVersion: version }, data: { publishedVersion: null },
      });
      await tx.auditLog.create({ data: {
        userId: actorId, action: 'TOPIC_WORK_TAKEDOWN', entity: 'topic_work', entityId: workId,
        details: JSON.stringify({ version, reason }),
      } });
    });
  }

  async helpful(key: string, userId: string) {
    if (!userId) throw new UnauthorizedException();
    await this.binding(key);
    return this.db.topicHelp.findMany({
      where: { userId, workVersion: { status: 'published', takenDownAt: null, work: { topicKey: key } } },
      select: { workId: true, version: true },
    });
  }

  async help(key: string, workId: string, userId: string, raw: unknown) {
    if (!userId) throw new UnauthorizedException();
    const parsed = feedback.safeParse(raw);
    if (!parsed.success || !id.safeParse(workId).success) throw new BadRequestException('请确认反馈对应的作品版本');
    await this.binding(key);
    const { version, helpful } = parsed.data;
    return this.db.$transaction(async tx => {
      if (!await lockWork(tx, key, workId)) throw new NotFoundException('未找到已发布版本');
      const published = await tx.topicWorkVersion.findFirst({
        where: { workId, version, status: 'published', publishedAt: { not: null }, takenDownAt: null,
          work: { topicKey: key, publishedVersion: version } },
        select: { workId: true },
      });
      if (!published) throw new NotFoundException('未找到已发布版本');
      const data = { workId, version, userId };
      if (helpful) await tx.topicHelp.createMany({ data: [data], skipDuplicates: true });
      else await tx.topicHelp.deleteMany({ where: data });
      return { helpful };
    });
  }
}
