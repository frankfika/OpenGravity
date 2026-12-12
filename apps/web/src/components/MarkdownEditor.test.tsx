import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownContent } from './MarkdownContent';
import { markdownSummary } from '../lib/markdownSummary';

function Editor({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <MarkdownEditor value={value} onChange={setValue} />;
}

describe('activity description editing', () => {
  it('formats selected text and previews the same content shown to participants', () => {
    render(<Editor initial="活动介绍" />);
    const textarea = screen.getByLabelText('活动介绍') as HTMLTextAreaElement;
    textarea.setSelectionRange(0, 4);
    fireEvent.click(screen.getByRole('button', { name: '加粗' }));
    expect(textarea.value).toBe('**活动介绍**');
    fireEvent.click(screen.getByRole('button', { name: '预览' }));
    expect(screen.getByText('活动介绍', { selector: 'strong' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));
    expect(screen.getByLabelText('活动介绍')).toHaveValue('**活动介绍**');
  });

  it('inserts an image from its URL and previews it', () => {
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: /^图片$/ }));
    fireEvent.change(screen.getByLabelText('图片地址'), { target: { value: 'https://example.com/poster.png' } });
    fireEvent.change(screen.getByLabelText('图片说明'), { target: { value: '活动海报' } });
    fireEvent.click(screen.getByRole('button', { name: '插入图片' }));
    fireEvent.click(screen.getByRole('button', { name: '预览' }));
    expect(screen.getByRole('img', { name: '活动海报' })).toHaveAttribute('src', 'https://example.com/poster.png');
  });

  it('appends imported Markdown without deleting existing content', async () => {
    render(<Editor initial="已有介绍" />);
    const file = new File(['## 赛程'], 'schedule.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'text', { value: async () => '## 赛程' });
    fireEvent.change(screen.getByLabelText('导入活动介绍文稿'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByLabelText('活动介绍')).toHaveValue('已有介绍\n\n## 赛程'));
  });

  it('rejects unsupported imports while preserving current content', () => {
    render(<Editor initial="保留内容" />);
    fireEvent.change(screen.getByLabelText('导入活动介绍文稿'), { target: { files: [new File(['<p>内容</p>'], 'content.html')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('.md 或 .txt');
    expect(screen.getByLabelText('活动介绍')).toHaveValue('保留内容');
  });
});

describe('activity description rendering', () => {
  it('preserves plain-text line breaks and renders lists', () => {
    const { container } = render(<MarkdownContent>{'第一行\n第二行\n\n- 项目一\n- 项目二'}</MarkdownContent>);
    expect(container.querySelector('p')).toHaveClass('whitespace-pre-line');
    expect(container.querySelector('p')?.textContent).toBe('第一行\n第二行');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('does not execute imported HTML or javascript links', () => {
    const { container } = render(<MarkdownContent>{'<script>alert(1)</script>\n\n[链接](javascript:alert%281%29)\n\n![图片](https://example.com/a.png)'}</MarkdownContent>);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('a')?.getAttribute('href') ?? '').not.toMatch(/^javascript:/);
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/a.png');
  });

  it('produces readable card summaries from formatting and links', () => {
    expect(markdownSummary('## 活动介绍\n\n**欢迎**参与 [比赛](https://example.com)\n- 项目展示')).toBe('活动介绍 欢迎参与 比赛 项目展示');
  });
});

describe('independent Markdown editors', () => {
  it('pastes an image into the selected field without changing the other editor or poster', async () => {
    const { uploadsApi } = await import('../lib/uploadsApi');
    const upload = vi.spyOn(uploadsApi, 'upload').mockResolvedValue({publicUrl:'/ai-academy/hackathons/content/img.webp'} as never);
    function Pair() {
      const [first,setFirst]=useState('第一段');
      const [second,setSecond]=useState('奖励');
      return <><MarkdownEditor label="规则" publicImages value={first} onChange={setFirst}/>
        <MarkdownEditor label="奖项" publicImages value={second} onChange={setSecond}/></>;
    }
    const view=render(<Pair/>);
    const [first, second] = screen.getAllByRole('textbox') as HTMLTextAreaElement[];
    expect(first.id).not.toBe(second.id);
    second.setSelectionRange(1,1);
    const file=new File(['sample'],'奖品.webp',{type:'image/webp'});
    fireEvent.paste(second,{clipboardData:{files:[file]}});
    await waitFor(()=>expect(second.value).toBe('奖![奖品](</ai-academy/hackathons/content/img.webp>)励'));
    expect(first.value).toBe('第一段');
    expect(upload.mock.calls[0][0].scope).toBe('hackathon-content-image');
    expect(upload.mock.calls[0][0].refId).toBeUndefined();
    view.unmount();
    upload.mockRestore();
  });
  it('retains text if the image fails and rejects unsupported files', async () => {
    const { uploadsApi }=await import('../lib/uploadsApi');
    const upload=vi.spyOn(uploadsApi,'upload').mockRejectedValue(new Error('offline'));
    render(<MarkdownEditor value="保留" onChange={vi.fn()} publicImages/>);
    const area=screen.getByRole('textbox');
    fireEvent.drop(area,{dataTransfer:{files:[new File(['x'],'x.svg',{type:'image/svg+xml'})]}});
    expect(screen.getByRole('alert')).toHaveTextContent('8 MB');
    expect(upload).not.toHaveBeenCalled();
    fireEvent.drop(area,{dataTransfer:{files:[new File(['x'],'x.png',{type:'image/png'})]}});
    await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('图片上传失败'));
    expect(area).toHaveValue('保留');
    expect(area).not.toHaveAttribute('readonly');
    upload.mockRestore();
  });
});
