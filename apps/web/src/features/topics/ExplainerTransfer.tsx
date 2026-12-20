import { useRef, useState } from 'react';
import { Download, FileUp } from 'lucide-react';
import {
  EXPLAINER_MAX_BYTES, parseExplainer, validateExplainer, type ExplainerFile, type TopicWork,
} from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { useDialogFocus } from '../../components/ui/useDialogFocus';
import { WorkSceneReader } from './WorkSceneReader';
import type { WorkDraft } from './topicWorkUtils';

// 导入导出只读写标题与场景，不依赖完整 WorkDraft 的送审字段
export type TransferDraft = Pick<WorkDraft, 'title' | 'scenes'>;

interface Props {
  draft: TransferDraft;
  myWorks: TopicWork[];
  topicName: string;
  onImport: (file: ExplainerFile) => void;
  // 下载成功后通知外层（例如清除「未导出」离开保护）
  onExported?: () => void;
}

function encodeDraft({ title, scenes }: TransferDraft) {
  // Only the original text may cross devices. Never serialize the full draft.
  const file: ExplainerFile = {
    format: 'og-explainer/1', title,
    scenes: scenes.map(({ heading, text }) => ({ heading, text })),
  };
  return new Blob([JSON.stringify(validateExplainer(file), null, 2)], { type: 'application/json' });
}

export function ExplainerTransfer({ draft, myWorks, topicName, onImport, onExported }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  const [candidate, setCandidate] = useState<ExplainerFile | null>(null);
  const [error, setError] = useState('');
  useDialogFocus(dialog, { open: !!candidate, onClose: () => setCandidate(null) });

  async function read(file: File) {
    setError('');
    if (file.size > EXPLAINER_MAX_BYTES) {
      setError('文件超过 256 KiB，请拆分讲解后重试。');
      return;
    }
    setReading(true);
    let source: string;
    try {
      source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      setError('文件读取失败，请选择 UTF-8 编码的讲解文件。');
      return;
    } finally {
      setReading(false);
    }
    try {
      setCandidate(parseExplainer(source));
    } catch (err) {
      setError(err instanceof Error ? err.message : '讲解格式错误。');
    }
  }

  function download() {
    setError('');
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(encodeDraft(draft));
      link.download = 'OpenGravity.explainer.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      onExported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败，草稿已保留。');
    }
  }

  const hasContent = !!(draft.title || draft.scenes.some(s => s.heading || s.text));
  return (
    <div className="rounded-xl border border-neutral-200 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-neutral-900">OpenGravity Studio</p>
          <p className="mt-1 text-xs text-neutral-600">原创讲解 · UTF-8 JSON · 最大 256 KiB</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} hidden type="file" accept=".json,application/json" aria-label="选择讲解文件"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void read(file);
            }} />
          <Button variant="secondary" size="sm" leftIcon={<FileUp size={16} />} isLoading={reading}
            onClick={() => input.current?.click()}>导入讲解</Button>
          <Button variant="ghost" size="sm" leftIcon={<Download size={16} />} onClick={download}>
            下载讲解
          </Button>
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-neutral-600">
        导入只在本机预览。草稿不会自动保存，下载的明文文件仅含标题和各页内容。
      </p>
      {error && <p role="alert" className="mt-2 text-danger-700">{error} 当前草稿未更改。</p>}
      {candidate && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-neutral-950/40 p-3">
          <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="explainer-preview" tabIndex={-1}
            className="max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-neutral-0 p-4 text-neutral-900 shadow-xl sm:p-6">
            <div>
              <h4 id="explainer-preview" className="text-lg font-semibold">本机预览 · 尚未送审</h4>
              <p className="mt-1 break-words text-neutral-700">目标话题「{topicName}」</p>
            </div>
            {hasContent && (
              <details className="rounded-xl bg-neutral-50 p-3">
                <summary tabIndex={0} className="cursor-pointer break-words">将替换当前草稿《{draft.title || '未命名'}》 · {draft.scenes.length} 页</summary>
                {draft.scenes.map((s, i) => (
                  <div className="mt-3 whitespace-pre-wrap break-words" key={i}>
                    <strong>{i + 1}. {s.heading}</strong><p>{s.text}</p>
                  </div>
                ))}
              </details>
            )}
            <p className="break-words font-semibold">导入《{candidate.title}》 · {candidate.scenes.length} 页</p>
            <WorkSceneReader scenes={candidate.scenes} readerKey="local" label="导入讲解预览" />
            {(draft.title.trim() === candidate.title || myWorks.some(w => w.title === candidate.title)) &&
              <p role="alert" className="text-warning-700">已有同名草稿或投稿，请核对是否重复。导入仅创建新作。</p>}
            <p>请重新填写署名，按需关联问题。改编许可默认关闭。网页修改不会写回原文件。</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setCandidate(null)}>取消导入</Button>
              <Button onClick={() => { onImport(candidate); setCandidate(null); }}>
                {hasContent ? '替换草稿并编辑' : '导入为新稿'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
