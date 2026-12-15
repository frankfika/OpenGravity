import { ConflictException } from '@nestjs/common';
import { GUARDS_METADATA, HEADERS_METADATA } from '@nestjs/common/constants';
import type { TopicWork } from '@secondplanet/shared-types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AiModelGatewayService } from '../ai-model-gateway/ai-model-gateway.service';
import { ChatCapabilityService } from './chat-capability.service';
import { TopicPreviewController } from './topic-preview.controller';
import { TopicPreviewService } from './topic-preview.service';

const key = 'synthetic-topic';
const selection = { workId: 'd631ead7-e145-4f31-a884-9b63eaeb8a46', version: 2 };
const reader = { user: { userId: 'reader', role: 'student' as const } };
const admin = { user: { userId: 'editor', role: 'admin' as const } };
const work: TopicWork = {
  topicKey: key, ...selection, status: 'published', title: '种子观察', byline: '作者占位',
  scenes: [
    { heading: '记录', text: '周二观察到第一片叶子。' },
    { heading: '测量', text: '幼苗高两厘米。' },
  ],
  questionNumbers: [], allowRemix: false,
};
const point = { text: '测量时，幼苗的高度为两厘米。', scene: 2, quote: '幼苗高两厘米' };

function fixture(enabled = false) {
  const works = { publicWorks: jest.fn().mockResolvedValue([work]) };
  const transport = {
    generate: jest.fn(), generateStream: jest.fn(),
  };
  const accounting = { aiRuntimeControl: { findUnique: jest.fn().mockResolvedValue({}) },
    aiUsage: { create: jest.fn() } };
  const provider = {
    getUserActive: jest.fn().mockResolvedValue(null),
    getActiveGlobal: jest.fn().mockResolvedValue({ provider: 'fixture', model: 'fixture' }),
  };
  const capability = new ChatCapabilityService(accounting as never, provider as never);
  const budgetCheck = jest.spyOn(capability, 'assertChatAllowed');
  const gateway = new AiModelGatewayService(accounting as never, { get: jest.fn() } as never,
    provider as never, transport);
  const service = new TopicPreviewService(works as never, capability, gateway, {
    get: (name: string) => name === 'TOPIC_AI_PREVIEW_ENABLED' && enabled ? 'true' : undefined,
  } as never);
  const controller = new TopicPreviewController(service);
  const reply = (data: unknown) => transport.generate.mockResolvedValue({
    text: JSON.stringify(data), tokensIn: 50, tokensOut: 20, usageEstimated: false,
  });
  reply({ points: [point] });
  return { controller, works, budgetCheck, provider, transport, accounting, reply };
}

describe('topic preview with the structured gateway and an in-memory transport', () => {
  it('attaches JWT, admin role and private response cache metadata to the routes', () => {
    const { preview, draft } = TopicPreviewController.prototype;
    expect(Reflect.getMetadata(GUARDS_METADATA, TopicPreviewController)).toContain(JwtAuthGuard);
    expect(Reflect.getMetadata(GUARDS_METADATA, draft)).toContain(RolesGuard);
    expect(Reflect.getMetadata(ROLES_KEY, draft)).toEqual(['admin']);
    for (const handler of [preview, draft]) {
      expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual(
        { name: 'Cache-Control', value: 'private, no-store' });
    }
  });

  it.each(['preview', 'draft'] as const)('returns a version-bound, cited %s', async route => {
    const { controller, works, transport, accounting } = fixture(true);
    works.publicWorks.mockResolvedValue([
      { ...work, reviewNote: 'omit-review-note' },
      { ...work, workId: 'a0726942-416b-4494-873f-e1843b0eec70', title: 'omit-unselected' },
    ]);
    const principal = route === 'draft' ? admin : reader;
    await expect(controller[route](key, principal, selection)).resolves.toEqual({
      kind: route === 'draft' ? 'knowledge_draft' : 'private_explanation',
      topicKey: key, ...selection, points: [point],
    });
    expect(works.publicWorks.mock.calls).toEqual([[key], [key]]);
    const prompt = transport.generate.mock.calls[0][0].prompt as string;
    expect(prompt).toContain(work.scenes[1].text);
    expect(prompt).not.toMatch(/omit-|作者占位/);
    expect(accounting.aiUsage.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      userId: principal.user.userId,
      feature: route === 'draft' ? 'topic_knowledge_draft' : 'topic_private_explanation',
    }) });
  });

  it('stops before reading sources or provider configuration without authorization', async () => {
    const { controller, works, budgetCheck } = fixture(true);
    await expect(controller.preview(key, { user: { ...reader.user, userId: '' } }, selection))
      .rejects.toMatchObject({ status: 401 });
    await expect(controller.draft(key, reader, selection)).rejects.toMatchObject({ status: 403 });
    expect(works.publicWorks).not.toHaveBeenCalled();
    expect(budgetCheck).not.toHaveBeenCalled();
  });

  it.each([{}, { workId: selection.workId }, { ...selection, version: '2' },
    { ...selection, scenes: work.scenes }, { ...selection, role: 'admin' },
    { ...selection, chatSessionId: 'private-chat' }])('rejects invalid selection %j', async body => {
    const { controller, works, budgetCheck } = fixture(true);
    await expect(controller.preview(key, reader, body)).rejects.toMatchObject({ status: 400 });
    expect(works.publicWorks).not.toHaveBeenCalled();
    expect(budgetCheck).not.toHaveBeenCalled();
  });

  it('keeps provider calls and credential lookup disabled by default', async () => {
    const { controller, budgetCheck, provider, transport } = fixture();
    await expect(controller.preview(key, reader, selection)).rejects.toMatchObject({ status: 503 });
    expect(budgetCheck).not.toHaveBeenCalled();
    expect(provider.getUserActive).not.toHaveBeenCalled();
    expect(transport.generate).not.toHaveBeenCalled();
  });

  it('propagates the existing chat budget denial before generation', async () => {
    const { controller, budgetCheck, accounting, transport } = fixture(true);
    accounting.aiRuntimeControl.findUnique.mockResolvedValue({ platformProviderBudgetDisabled: true });
    await expect(controller.preview(key, reader, selection)).rejects.toMatchObject({ status: 429 });
    expect(budgetCheck).toHaveBeenCalledWith(reader.user.userId);
    expect(transport.generate).not.toHaveBeenCalled();
  });

  it.each([
    [], [{ ...work, topicKey: 'another-topic' }], [{ ...work, version: 3 }],
    [{ ...work, status: 'pending' }], [{ ...work, status: 'failed' }], [work, work],
  ])('requires one current published version (%#)', async (...rows) => {
    const { controller, works, transport } = fixture(true);
    works.publicWorks.mockResolvedValue(rows);
    await expect(controller.preview(key, reader, selection)).rejects.toMatchObject({ status: 404 });
    expect(transport.generate).not.toHaveBeenCalled();
  });

  it('stops when the source has no usable scenes', async () => {
    const { controller, works, transport } = fixture(true);
    works.publicWorks.mockResolvedValue([{ ...work, scenes: [] }]);
    await expect(controller.preview(key, reader, selection)).rejects.toMatchObject({ status: 422 });
    expect(transport.generate).not.toHaveBeenCalled();
  });

  it.each([
    [{ points: [] }, 422],
    [{ points: [{ ...point, scene: 1 }] }, 502],
    [{ points: [{ ...point, scene: 3 }] }, 502],
    [{ points: [{ ...point, quote: '不存在的原文' }] }, 502],
    [{ points: [{ ...point, quote: ' ' }] }, 502],
    [{ points: [{ ...point, text: '<script>broken</script>' }] }, 502],
    [{ points: [{ ...point, scene: '2' }] }, 502],
    [{ points: [point], publish: true }, 502],
  ] as const)('rejects ungrounded or invalid model output %#', async (output, status) => {
    const { controller, reply } = fixture(true);
    reply(output);
    await expect(controller.draft(key, admin, selection)).rejects.toMatchObject({ status });
  });

  it('discards the draft when the binding is revoked during generation', async () => {
    const { controller, works } = fixture(true);
    works.publicWorks.mockResolvedValueOnce([work]).mockRejectedValueOnce(new ConflictException());
    await expect(controller.draft(key, admin, selection)).rejects.toMatchObject({ status: 409 });
  });

  it('discards a preview if the source changes under the same version', async () => {
    const { controller, works } = fixture(true);
    works.publicWorks.mockResolvedValueOnce([work]).mockResolvedValueOnce([{ ...work, title: '变更' }]);
    await expect(controller.preview(key, reader, selection)).rejects.toMatchObject({ status: 409 });
  });

  it('propagates a provider timeout without returning a partial preview', async () => {
    const { controller, transport } = fixture(true);
    transport.generate.mockRejectedValue(new Error('AI_PROVIDER_TIMEOUT'));
    await expect(controller.preview(key, reader, selection)).rejects.toThrow('AI_PROVIDER_TIMEOUT');
    expect(transport.generate).toHaveBeenCalledTimes(1);
  });
});
