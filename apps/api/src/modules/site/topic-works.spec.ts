import {
  BadRequestException, ConflictException, ForbiddenException, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { TopicWorksService } from './topic-works.service';

const key = 'studio';
const authorId = 'author-a';
const requestId = '89a2553e-8e60-4feb-b66a-e39875e84129';
const topic = { key, repository: 'user/demo/studio', createdAtMs: 14 };
const row = {
  authorId, requestId, workId: '78711a93-47fa-4ddf-8da9-aef26eb6c258', version: 1,
  createdAt: new Date('2026-12-20T00:00:00.000Z'), work: { topicKey: key, authorId },
};

function setup() {
  const topics = { forWorks: jest.fn().mockResolvedValue(topic) };
  const space = jest.fn().mockResolvedValue({ ...topic, createdAtMs: BigInt(topic.createdAtMs) });
  const lookup = jest.fn().mockResolvedValue(row);
  const db = { topicSpace: { findUnique: space }, topicWorkVersion: { findFirst: lookup } };
  const works = new TopicWorksService(db as never, topics as never);
  return { works, topics, space, lookup };
}

describe('exact web submission receipt', () => {
  it('requires identity, then validates the path before resolving any binding', async () => {
    const { works, topics, lookup } = setup();
    await expect(works.exactReceipt('INVALID', '', '')).rejects.toThrow(UnauthorizedException);
    for (const [topicKey, id] of [
      ['Studio', requestId], ['a/b', requestId], [key, ''], [key, 'not-a-uuid'], [key, requestId + ' '],
    ]) {
      await expect(works.exactReceipt(topicKey, authorId, id)).rejects.toThrow(BadRequestException);
    }
    expect(topics.forWorks).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('checks the topic policy, repository identity and stored binding before looking up a receipt', async () => {
    const { works, topics, space, lookup } = setup();
    const read = () => works.exactReceipt(key, authorId, requestId);
    for (const error of [new ForbiddenException(), new NotFoundException(), new ServiceUnavailableException()]) {
      topics.forWorks.mockRejectedValueOnce(error);
      await expect(read()).rejects.toBe(error);
    }
    expect(space).not.toHaveBeenCalled();
    space.mockResolvedValueOnce({ ...topic, createdAtMs: BigInt(15) });
    await expect(read()).rejects.toThrow(ConflictException);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('scopes the version query to both owners, the topic and the request', async () => {
    const { works, lookup } = setup();
    await expect(works.exactReceipt(key, authorId, requestId)).resolves.toEqual({
      protocolVersion: 1, topicKey: key, workId: row.workId, version: 1,
      requestId, submittedAt: row.createdAt.toISOString(),
    });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({
      where: { authorId, requestId, work: { topicKey: key, authorId } },
    }));
  });

  it('treats collation aliases and absent rows as the same miss', async () => {
    const { works, lookup } = setup();
    for (const result of [null, { ...row, requestId: requestId.toUpperCase() },
      { ...row, authorId: authorId.toUpperCase() }, { ...row, work: { ...row.work, authorId: 'AUTHOR-A' } },
      { ...row, work: { ...row.work, topicKey: 'Studio' } }]) {
      lookup.mockResolvedValueOnce(result);
      await expect(works.exactReceipt(key, authorId, requestId)).rejects.toMatchObject({
        status: 404, message: '未查到投稿回执',
      });
    }
  });

  it('translates database outages to a generic 503 before raw errors reach the logger', async () => {
    const { works, space, lookup } = setup();
    for (const operation of [space, lookup]) {
      operation.mockRejectedValueOnce(new Error('synthetic database failure'));
      await expect(works.exactReceipt(key, authorId, requestId)).rejects.toMatchObject({
        status: 503, message: '暂时无法查询投稿回执',
      });
    }
  });
});

describe('version takedown', () => {
  const input = { version: 1, reason: '撤回' };

  it('requires an actor, a work UUID and a strictly typed version and reason before binding', async () => {
    const { works, topics } = setup();
    await expect(works.takedown(key, row.workId, '', input)).rejects.toThrow(UnauthorizedException);
    await expect(works.takedown(key, 'invalid', authorId, input)).rejects.toThrow(BadRequestException);
    for (const body of [
      null, {}, { version: 1 }, { reason: '撤回' }, { ...input, note: 'extra' },
      ...[0, -1, 0.5, '1', 2147483648].map(version => ({ ...input, version })),
      ...[null, 42, '  \t', '字'.repeat(501)].map(reason => ({ ...input, reason })),
    ]) {
      await expect(works.takedown(key, row.workId, authorId, body)).rejects.toThrow(BadRequestException);
    }
    expect(topics.forWorks).not.toHaveBeenCalled();
  });

  it('checks the configured repository and stored binding before opening a transaction', async () => {
    const { works, topics, space } = setup();
    const remove = () => works.takedown(key, row.workId, authorId, input);
    topics.forWorks.mockRejectedValueOnce(new ForbiddenException());
    await expect(remove()).rejects.toThrow(ForbiddenException);
    expect(space).not.toHaveBeenCalled();
    space.mockResolvedValueOnce({ ...topic, createdAtMs: BigInt(15) });
    await expect(remove()).rejects.toThrow(ConflictException);
  });

  it('clears only the matching pointer and skips all writes when the version is already marked', async () => {
    const { workId } = row;
    const published = { status: 'published', publishedAt: new Date(), takenDownAt: null };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: workId }]),
      topicWorkVersion: {
        findUnique: jest.fn().mockResolvedValueOnce(published).mockResolvedValueOnce({ ...published, takenDownAt: new Date() }),
        update: jest.fn(),
      },
      topicWork: { updateMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    const db = {
      topicSpace: { findUnique: jest.fn().mockResolvedValue({ ...topic, createdAtMs: BigInt(topic.createdAtMs) }) },
      $transaction: (run: (client: typeof tx) => Promise<void>) => run(tx),
    };
    const works = new TopicWorksService(db as never, { forWorks: async () => topic } as never);
    const reason = '字'.repeat(500);
    await works.takedown(key, workId, 'admin', { version: 1, reason: ' ' + reason + ' ' });
    await works.takedown(key, workId, 'admin', input);
    expect(tx.topicWorkVersion.update.mock.calls).toEqual([[{
      where: { workId_version: { workId, version: 1 } }, data: { takenDownAt: expect.any(Date) },
    }]]);
    expect(tx.topicWork.updateMany.mock.calls).toEqual([[{
      where: { id: workId, topicKey: key, publishedVersion: 1 }, data: { publishedVersion: null },
    }]]);
    expect(tx.auditLog.create.mock.calls).toEqual([[{ data: {
      userId: 'admin', action: 'TOPIC_WORK_TAKEDOWN', entity: 'topic_work', entityId: workId,
      details: JSON.stringify({ version: 1, reason }),
    } }]]);
  });
});
