import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  topicReview, topicScene, topicSubmission, type TopicSubmission, type TopicWork,
} from '@secondplanet/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { TopicsService } from './topics.service';

const playback = z.array(topicScene).min(1).max(20);
const id = z.string().uuid().regex(/^[0-9a-f-]+$/);
const feedback = z.object({ version: z.number().int().positive().max(2147483647), helpful: z.boolean() }).strict();
const include = { source: { select: { byline: true } } } as const;
type Version = Prisma.TopicWorkVersionGetPayload<{ include: typeof include }>;
type Binding = Awaited<ReturnType<TopicsService['forWorks']>>;
const conflict = () => new ConflictException('作品基线已变化，请保留草稿并刷新核对最新版本');
const mismatch = () => new ConflictException('话题与原仓库不一致，已停止读写');
const identity = (workId: string, version: number) => ({ workId_version: { workId, version } });

function receipt(topicKey: string, row: Version): TopicWork {
  const result = playback.safeParse(row.scenes);
  return {
    topicKey, workId: row.workId, version: row.version, title: row.title, byline: row.byline,
    scenes: result.success ? result.data : [],
    questionNumbers: z.array(z.number().int().positive()).parse(row.questionNumbers),
    status: z.enum(['pending', 'returned', 'failed', 'published']).parse(row.status),
    allowRemix: row.allowRemix,
    ...(row.status !== 'published' && row.reviewNote ? { reviewNote: row.reviewNote } : {}),
    ...(row.sourceWorkId && row.sourceVersion ? {
      derivedFrom: { topicKey, workId: row.sourceWorkId, version: row.sourceVersion },
      sourceByline: row.source?.byline,
    } : {}),
  };
}

@Injectable()
export class TopicWorksService {
  constructor(private readonly db: PrismaService, private readonly topics: TopicsService) {}

  private async binding(key: string): Promise<Binding> {
    const topic = await this.topics.forWorks(key);
    const stored = await this.db.topicSpace.findUnique({ where: { key } });
    if (stored && (stored.repository !== topic.repository || stored.createdAtMs !== BigInt(topic.createdAtMs))) {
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
        ...(view === 'public' ? { status: 'published', publishedAt: { not: null } } : {}),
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

  private async replay(authorId: string, requestId: string, fingerprint: string, key: string) {
    const prior = await this.db.topicWorkVersion.findUnique({
      where: { authorId_requestId: { authorId, requestId } }, include,
    });
    if (!prior) return null;
    if (prior.fingerprint !== fingerprint) throw new ConflictException('该请求编号已用于不同的投稿');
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
        const space = await tx.topicSpace.findUnique({ where: { key } });
        if (!space || space.key !== key || space.repository !== topic.repository ||
            space.createdAtMs !== BigInt(topic.createdAtMs)) throw mismatch();
        await this.checkSource(tx, key, input);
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
    const source = await tx.topicWorkVersion.findFirst({
      where: { workId, version, work: { topicKey: key }, status: 'published',
        publishedAt: { not: null }, allowRemix: true },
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

  async helpful(key: string, userId: string) {
    if (!userId) throw new UnauthorizedException();
    await this.binding(key);
    return this.db.topicHelp.findMany({
      where: { userId, workVersion: { status: 'published', work: { topicKey: key } } },
      select: { workId: true, version: true },
    });
  }

  async help(key: string, workId: string, userId: string, raw: unknown) {
    if (!userId) throw new UnauthorizedException();
    const parsed = feedback.safeParse(raw);
    if (!parsed.success || !id.safeParse(workId).success) throw new BadRequestException('请确认反馈对应的作品版本');
    await this.binding(key);
    const { version, helpful } = parsed.data;
    const published = await this.db.topicWorkVersion.findFirst({
      where: { workId, version, status: 'published', publishedAt: { not: null },
        work: { topicKey: key, publishedVersion: version } },
      select: { workId: true },
    });
    if (!published) throw new NotFoundException('未找到已发布版本');
    const data = { workId, version, userId };
    if (helpful) await this.db.topicHelp.createMany({ data: [data], skipDuplicates: true });
    else await this.db.topicHelp.deleteMany({ where: data });
    return { helpful };
  }
}
