import { describe, it, vi, expect } from 'vitest';
import { articleFields, importDocument } from './documentImport';

describe('local Word import', () => {
  it('keeps text, pasted pictures, links and tables in order and ignores markup that should not run', async () => {
    const upload = vi.fn().mockResolvedValueOnce('/editor/one.png').mockResolvedValueOnce('/editor/two.png');
    const { text, missing } = await importDocument(
      {
        html: '<p class="MsoTitle">周末工作坊</p><p>第一段<b>要点</b></p><img alt="配图" src="file:///clip1.png"><p>另一段</p><img src="data:image/png;base64,aGVsbG8="><table><tr><th>日程</th></tr><tr><td>下午</td></tr></table><p><a href="https://example.org/info">详情</a></p><script>bad()</script><a href="javascript:alert(1)">不跳转</a>',
        files: [new File(['bytes'], 'one.png', { type: 'image/png' })],
      },
      { upload },
    );
    expect(missing).toBe(0);
    expect(text).toMatch(/# 周末工作坊[\s\S]*第一段\*\*要点\*\*[\s\S]*one\.png[\s\S]*另一段[\s\S]*two\.png/);
    expect(text).toContain('| 日程 |\n| --- |\n| 下午 |');
    expect(text).toContain('[详情](<https://example.org/info>)');
    expect(text).not.toMatch(/bad\(\)|javascript:|file:|data:image/);
    expect(articleFields(text).title).toBe('周末工作坊');
    expect(upload).toHaveBeenCalledTimes(2);
  });
  it('recovers pictures from Office RTF when HTML references a local file', async () => {
    const upload = vi.fn().mockResolvedValue('/editor/one.png');
    const result = await importDocument(
      {
        html: '<p>图片<img src="file:///word/image001.png"></p>',
        rtf: '{\\rtf1{\\pict\\pngblip\\picw1 89504e470d0a1a0a01020304}}',
        files: [],
      },
      { upload },
    );
    expect(result.text).toContain('one.png');
    expect(upload.mock.calls[0][0].type).toBe('image/png');
  });
  it('marks unavailable content, never transfers private images, and preserves plain text', async () => {
    const doc = {
      html: '<h2>我的作品</h2><p><b>原型</b><img src="file:///private.png"></p>',
      files: [new File(['a'], 'a.png', { type: 'image/png' })],
    };
    const upload = vi.fn();
    const result = await importDocument(doc, { plain: true, upload });
    expect(result.text).toBe('我的作品\n\n原型【插图 1 · 待补图】');
    expect(upload).not.toHaveBeenCalled();
    expect((await importDocument(doc)).missing).toBe(1);
  });
  it('stops when a picture cannot be uploaded', async () => {
    const upload = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(
      importDocument(
        {
          html: '<p>标题<img src="file:///a.png"></p>',
          files: [new File(['abc'], 'a.png', { type: 'image/png' })],
        },
        { upload },
      ),
    ).rejects.toThrow('图片上传失败');
  });
});
