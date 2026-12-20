/**
 * ExplainerSubmissionImport — 讲解导入测试
 * 覆盖:取消不改输入 / 无效与敏感字段 / 超长拒绝 / 确认后仅写入本地表单
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EXPLAINER_MAX_BYTES } from '@secondplanet/shared-types';
import { ExplainerSubmissionImport } from './ExplainerSubmissionImport';

const VALID = {
  format: 'og-explainer/1',
  title: '我的讲解',
  scenes: [{ heading: '第一页', text: '正文内容' }],
};

function jsonFile(value: unknown, raw?: string) {
  const source = raw ?? JSON.stringify(value);
  const file = new File([source], 'deck.json', { type: 'application/json' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => new TextEncoder().encode(source).buffer,
  });
  return file;
}

function setup(props: Partial<Parameters<typeof ExplainerSubmissionImport>[0]> = {}) {
  const onImport = vi.fn();
  render(
    <ExplainerSubmissionImport hasContent={false} maxLength={5000} onImport={onImport} {...props} />,
  );
  return onImport;
}

function pick(file: File) {
  fireEvent.change(screen.getByLabelText('选择讲解文件'), { target: { files: [file] } });
}

describe('ExplainerSubmissionImport', () => {
  it('预览后取消导入，不写入表单', async () => {
    const onImport = setup();
    pick(jsonFile(VALID));

    expect(await screen.findByText('本机预览 · 尚未写入表单')).toBeInTheDocument();
    expect(screen.getByText('我的讲解')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消导入' }));

    expect(screen.queryByText('本机预览 · 尚未写入表单')).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('拒绝非 JSON、错误格式与超长文件，且不截断', async () => {
    const onImport = setup();
    pick(jsonFile(null, '{ not json'));
    expect(await screen.findByRole('alert')).toHaveTextContent('JSON 格式错误');
    expect(onImport).not.toHaveBeenCalled();

    pick(jsonFile({ format: 'og-explainer/2', title: 'x', scenes: VALID.scenes }));
    expect(await screen.findByRole('alert')).toHaveTextContent('仅支持 og-explainer/1 格式');

    const big = jsonFile(VALID);
    Object.defineProperty(big, 'size', { value: EXPLAINER_MAX_BYTES + 1 });
    pick(big);
    expect(await screen.findByRole('alert')).toHaveTextContent('超过 256 KiB');
    expect(screen.queryByText('本机预览 · 尚未写入表单')).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('拒绝携带署名、令牌等额外字段的讲解', async () => {
    const onImport = setup();
    pick(jsonFile({ ...VALID, token: 'secret', byline: '某人' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('讲解含有额外字段');
    expect(screen.queryByText('本机预览 · 尚未写入表单')).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('正文超过介绍字数上限时整体拒绝导入', async () => {
    const onImport = setup({ maxLength: 100 });
    pick(jsonFile({ ...VALID, scenes: [{ heading: '页', text: '长'.repeat(500) }] }));

    expect(await screen.findByRole('alert')).toHaveTextContent('超过作品介绍字数上限');
    expect(onImport).not.toHaveBeenCalled();
  });

  it('确认权利后才写入表单，场景文字放入纯文本代码块', async () => {
    const payload = {
      ...VALID,
      title: '导入标题',
      scenes: [{ heading: '钩子', text: '看 ![图](https://evil.example/x.png) <script>alert(1)</script>' }],
    };
    const onImport = setup({ hasContent: true });
    pick(jsonFile(payload));

    expect(await screen.findByText('导入标题')).toBeInTheDocument();
    expect(screen.getByText(/导入将覆盖当前已填写的标题与介绍/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入到表单' })).toBeDisabled();
    expect(onImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: /拥有将其用作参赛材料的权利/ }));
    fireEvent.click(screen.getByRole('button', { name: '导入到表单' }));

    expect(onImport).toHaveBeenCalledTimes(1);
    const draft = onImport.mock.calls[0][0];
    expect(draft.title).toBe('导入标题');
    expect(draft.description).toContain('```text');
    expect(draft.description).toContain('![图](https://evil.example/x.png)');
    // 不可信原文只出现在代码块内部
    expect(draft.description.split('```')[0]).not.toContain('https://evil.example');
    expect(screen.queryByText('本机预览 · 尚未写入表单')).toBeNull();
  });

  it('已有内容时提示覆盖，取消后保留预览外状态', async () => {
    const onImport = setup({ hasContent: true });
    pick(jsonFile(VALID));
    await screen.findByText('本机预览 · 尚未写入表单');
    fireEvent.click(screen.getByRole('checkbox', { name: /拥有将其用作参赛材料的权利/ }));
    fireEvent.click(screen.getByRole('button', { name: '取消导入' }));
    expect(onImport).not.toHaveBeenCalled();
  });
});
