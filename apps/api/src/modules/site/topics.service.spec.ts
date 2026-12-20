import {
  BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { topicWorkReference } from '@secondplanet/shared-types';
import { TopicsService } from './topics.service';

const topic = { name: '算法', key: 'algo', repository: 'user/demo/algorithms', createdAtMs: 14, allowQuestions: true };
const info = { name: topic.repository, created_at_ms: 14, archived: false, deleted_at_ms: null, visibility: 'public' };
const input = { title: '为什么要先排序？', requestId: 'eb59930a-b7e7-473a-93f8-006a1496e11e', confirmPublic: true };
const result = { title: input.title, repo: topic.repository, number: 9, state: 'open', body: 'private', author: 'bot' };
const questions = { repo: topic.repository, issues: [result], truncated: true };
function setup(config: unknown = [topic]) {
  const run = jest.fn();
  const service = new TopicsService(new ConfigService({ SCION_TOPICS_JSON: JSON.stringify(config) }), { run } as never);
  return { run, service };
}

describe('Scion topic boundary', () => {
  it('defaults to no topics and rejects invalid or ambiguous bindings', async () => {
    const { run, service } = setup([]);
    expect(service.list()).toEqual([]);
    await expect(service.questions('algo')).rejects.toThrow(NotFoundException);
    expect(run).not.toHaveBeenCalled();
    for (const config of [[topic, topic], [{ ...topic, repository: 'user/../app' }],
      [topic, { ...topic, key: 'other' }]]) {
      expect(() => setup(config).service.list()).toThrow(ServiceUnavailableException);
    }
  });

  it('projects only public fields and keeps the real number and state', async () => {
    const { service, run } = setup();
    run.mockResolvedValueOnce(info).mockResolvedValueOnce({ ...questions, issues: [{ ...result, state: 'closed' }] });
    await expect(service.questions('algo')).resolves.toEqual({
      hasMore: true, questions: [{ title: input.title, topicKey: 'algo', number: 9, state: 'closed' }],
    });
  });

  it.each([{ name: 'user/demo/other' }, { created_at_ms: 15 }, { archived: true },
    { visibility: 'private' }, { deleted_at_ms: 19 }])('blocks changed repository %j', async change => {
    const { service, run } = setup();
    run.mockResolvedValueOnce({ ...info, ...change });
    await expect(service.create('algo', 'u', input)).rejects.toThrow(NotFoundException);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never mixes issue numbers across repos or accepts a mismatched upstream receipt', async () => {
    const { service, run } = setup();
    run.mockResolvedValueOnce(info).mockResolvedValueOnce({ ...questions, issues: [{ ...result, repo: 'user/other/repo' }] })
      .mockResolvedValueOnce(info).mockResolvedValueOnce({ ...result, title: 'other' });
    await expect(service.questions('algo')).rejects.toThrow(ServiceUnavailableException);
    await expect(service.create('algo','u', input)).rejects.toThrow(ServiceUnavailableException);
  });

  it('requires identity, explicit consent, write permission and no private fields', async () => {
    const { service, run } = setup([{ ...topic, allowQuestions: false }]);
    await expect(service.create('algo', '', input)).rejects.toThrow(UnauthorizedException);
    for (const body of [{ ...input, confirmPublic: false }, { ...input, chat: 'private' },
      { ...input, title: 'aa\nbb' }, { ...input, requestId: '' }]) {
      await expect(service.create('algo', 'u', body)).rejects.toThrow(BadRequestException);
    }
    await expect(service.create('algo', 'u', input)).rejects.toThrow(ForbiddenException);
    expect(run).not.toHaveBeenCalled();
  });

  it('scopes the same retry key to the actor and sends a single argument for the title', async () => {
    const { service, run } = setup();
    const title = '--label=agent-ready';
    for (const user of ['one','one','two']) {
      run.mockResolvedValueOnce(info).mockResolvedValueOnce({ ...result, title });
      expect(await service.create('algo', user, { ...input, title })).toEqual({
        topicKey: 'algo', number: 9, state: 'open', title,
      });
    }
    const requests = [1,3,5].map(i => run.mock.calls[i][0]);
    expect(requests[0]).toContain('--message=' + title);
    expect(requests[0]).not.toContain(title);
    expect(requests[0]).toEqual(requests[1]);
    expect(requests[0].at(-1)).not.toBe(requests[2].at(-1));
    expect(requests[0]).not.toContain('one');
  });

  it('keeps the two write capabilities independent and does not fabricate a receipt', async () => {
    const { service, run } = setup();
    run.mockResolvedValueOnce(info);
    await expect(service.forWorks('algo')).rejects.toThrow(ForbiddenException);
    run.mockResolvedValueOnce(info).mockRejectedValueOnce(new ServiceUnavailableException());
    await expect(service.create('algo', 'u', input)).rejects.toThrow(ServiceUnavailableException);
    const works = setup([{ ...topic, allowWorks: true, allowQuestions: false }]);
    works.run.mockResolvedValueOnce(info);
    await expect(works.service.forWorks('algo')).resolves.toMatchObject({
      allowWorks: true, workSubmissionsPaused: false,
    });
    await expect(works.service.create('algo', 'u', input)).rejects.toThrow(ForbiddenException);
  });

  it('accepts only a boolean submission pause and retains the independent question policy', async () => {
    const { service, run } = setup([{ ...topic, allowWorks: true, workSubmissionsPaused: true }]);
    run.mockResolvedValueOnce(info).mockResolvedValueOnce(info).mockResolvedValueOnce(result);
    await expect(service.forWorks('algo')).resolves.toMatchObject({ workSubmissionsPaused: true });
    await expect(service.create('algo', 'u', input)).resolves.toMatchObject({ number: 9 });
    expect(() => setup([{ ...topic, workSubmissionsPaused: 'false' }]).service.list())
      .toThrow(ServiceUnavailableException);
  });

  it('permits free-standing works and several works referencing a single issue', () => {
    const work = { topicKey: 'algo', workId: input.requestId, version: 1 };
    expect(topicWorkReference.parse(work).questionNumbers).toEqual([]);
    for (const workId of [work.workId, 'bf01ecb7-f50d-43a7-9261-ed93f911e78b']) {
      expect(topicWorkReference.parse({ ...work, workId, questionNumbers: [9] }).questionNumbers).toEqual([9]);
    }
    expect(topicWorkReference.safeParse({ ...work, questionNumbers: [9, 9] }).success).toBe(false);
  });
});
