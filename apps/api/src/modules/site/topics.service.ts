import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  publicTopicQuestion, topicKey, type TopicQuestion, type TopicQuestions, type TopicSummary,
} from '@secondplanet/shared-types';
import { TopicScionClient } from './topic-scion.client';

const binding = z.object({
  key: topicKey,
  name: z.string().trim().min(1).max(80),
  repository: z.string().max(191).regex(/^(?:user|org)\/[a-zA-Z0-9][\w.-]*(?:\/[a-zA-Z0-9][\w.-]*)+$/),
  createdAtMs: z.number().int().positive().safe(),
  allowQuestions: z.boolean().default(false),
  allowWorks: z.boolean().default(false),
  workSubmissionsPaused: z.boolean().default(false),
}).strict();
type Binding = z.infer<typeof binding>;
const issue = z.object({
  repo: z.string(),
  title: z.string().min(1),
  number: z.number().int().positive().safe(),
  state: z.enum(['open', 'closed']),
});
const issueList = z.object({
  repo: z.string(), issues: z.array(issue).max(50), truncated: z.boolean(),
});
const invalidUpstream = () => new ServiceUnavailableException('无法核实话题仓库的数据');

@Injectable()
export class TopicsService {
  constructor(private readonly config: ConfigService, private readonly scion: TopicScionClient) {}

  private bindings(): Binding[] {
    try {
      const raw = this.config.get<string>('SCION_TOPICS_JSON') ?? '[]';
      const topics = z.array(binding).max(100).parse(JSON.parse(raw));
      if (new Set(topics.map(t => t.key)).size !== topics.length ||
          new Set(topics.map(t => t.repository.toLowerCase())).size !== topics.length) {
        throw new Error('Duplicate topic binding');
      }
      return topics;
    } catch {
      throw new ServiceUnavailableException('话题目录配置无效');
    }
  }

  list(): TopicSummary[] {
    return this.bindings().map(({ key, name, repository, allowQuestions, allowWorks }) =>
      ({ key, name, repository, allowQuestions, allowWorks }));
  }

  private async resolve(key: string, write = false) {
    const topic = this.bindings().find(t => t.key === key);
    if (!topic) throw new NotFoundException('没有这个话题');
    if (write && !topic.allowQuestions) throw new ForbiddenException('话题暂不接受提问');
    const info = z.object({
      name: z.literal(topic.repository), visibility: z.literal('public'),
      created_at_ms: z.literal(topic.createdAtMs), deleted_at_ms: z.null(), archived: z.literal(false),
    });
    if (!info.safeParse(await this.scion.run(['repo', 'info', topic.repository])).success) {
      throw new NotFoundException('话题仓库暂不可用');
    }
    return topic;
  }

  async forWorks(key: string) {
    const topic = await this.resolve(key);
    if (!topic.allowWorks) throw new ForbiddenException('这个话题暂未开放作品');
    return topic;
  }

  private project(topic: Binding, value: z.infer<typeof issue>): TopicQuestion {
    if (value.repo !== topic.repository) throw invalidUpstream();
    return { topicKey: topic.key, number: value.number, title: value.title, state: value.state };
  }

  async questions(key: string): Promise<TopicQuestions> {
    const topic = await this.resolve(key);
    return this.readQuestions(topic);
  }

  async readQuestions(topic: Binding): Promise<TopicQuestions> {
    const result = issueList.safeParse(await this.scion.run([
      '--repo', topic.repository, 'issue', 'ls', '--state', 'all', '--omit-body', '--limit', '50',
    ]));
    if (!result.success || result.data.repo !== topic.repository) throw invalidUpstream();
    return {
      questions: result.data.issues.map(item => this.project(topic, item)),
      hasMore: result.data.truncated,
    };
  }

  async create(key: string, userId: string, body: unknown): Promise<TopicQuestion> {
    if (!userId) throw new UnauthorizedException();
    const parsed = publicTopicQuestion.safeParse(body);
    if (!parsed.success) throw new BadRequestException('请确认公开单行问题，长度为 4 到 120 个字符');
    const { title, requestId } = parsed.data;
    const topic = await this.resolve(key, true);
    const id = createHash('sha256')
      .update(JSON.stringify([topic.key, topic.repository, userId, requestId])).digest('hex');
    const result = issue.safeParse(await this.scion.run([
      '--repo', topic.repository, 'issue', 'create', '--message=' + title,
      '--body', '由 OpenGravity 话题助手代用户提交的公开问题。', '--idempotency-key', id,
    ]));
    if (!result.success || result.data.title !== title) throw invalidUpstream();
    return this.project(topic, result.data);
  }
}
