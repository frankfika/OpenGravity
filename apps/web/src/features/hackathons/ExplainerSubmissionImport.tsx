import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { EXPLAINER_MAX_BYTES, parseExplainer, type ExplainerFile } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';

interface Props {
  hasContent: boolean;
  disabled?: boolean;
  maxLength: number;
  onImport: (draft: { title: string; description: string }) => void;
  onBusyChange?: (busy: boolean) => void;
}

// 讲解 JSON 不可信：场景文字一律装进纯文本代码块，其中的 Markdown、
// 图片、URL、HTML 在编辑器预览里不会变成网络请求或可执行内容。
function codeBlock(text: string) {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return fence + 'text\n' + text + '\n' + fence;
}

function toDescription(file: ExplainerFile) {
  return file.scenes
    .map((s, i) => '第 ' + (i + 1) + ' 页（共 ' + file.scenes.length + ' 页）\n\n' + codeBlock(s.heading + '\n\n' + s.text))
    .join('\n\n');
}

export function ExplainerSubmissionImport({ hasContent, disabled, maxLength, onImport, onBusyChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const readId = useRef(0);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [candidate, setCandidate] = useState<{ file: ExplainerFile; description: string } | null>(null);

  // 读取中或预览对话打开期间置忙,主表单据此禁用保存/提交;卸载时复位
  useEffect(() => {
    onBusyChange?.(reading || candidate !== null);
    return () => onBusyChange?.(false);
  }, [reading, candidate, onBusyChange]);

  function reset() {
    setCandidate(null);
    setConfirmed(false);
  }

  async function read(file: File) {
    const id = ++readId.current;
    setError('');
    reset();
    if (file.size > EXPLAINER_MAX_BYTES) {
      setError('讲解文件超过 256 KiB，请重新导出。表单内容未更改。');
      return;
    }
    setReading(true);
    let source: string;
    try {
      source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      if (id === readId.current) setError('文件读取失败，请选择 UTF-8 编码的讲解 JSON。表单内容未更改。');
      return;
    } finally {
      if (id === readId.current) setReading(false);
    }
    if (id !== readId.current) return; // 已有更新的读取在进行，丢弃本次结果
    let parsed: ExplainerFile;
    try {
      parsed = parseExplainer(source);
    } catch (err) {
      setError((err instanceof Error ? err.message : '讲解格式错误。') + ' 表单内容未更改。');
      return;
    }
    const description = toDescription(parsed);
    if (description.length > maxLength) {
      setError('讲解正文超过作品介绍字数上限（' + maxLength + ' 字），无法导入，请手动摘写。表单内容未更改。');
      return;
    }
    setCandidate({ file: parsed, description });
  }

  return (
    <div className="rounded-xl border border-dashed border-neutral-300 p-3 text-xs text-neutral-600">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>已有 OpenGravity 网页或 Studio 导出的讲解？可导入为本地草稿（og-explainer/1 · UTF-8 · ≤ 256 KiB）。</p>
        <input
          ref={input}
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="选择讲解文件"
          disabled={disabled}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void read(file);
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={<FileUp size={14} aria-hidden="true" />}
          isLoading={reading}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          导入讲解
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-danger-700">
          {error}
        </p>
      )}
      {candidate && (
        <div className="mt-3 space-y-3 rounded-lg bg-neutral-50 p-3 text-neutral-800">
          <p className="font-semibold">本机预览 · 尚未写入表单</p>
          <p className="break-words text-sm font-semibold">{candidate.file.title}</p>
          <ol className="max-h-48 space-y-2 overflow-y-auto">
            {candidate.file.scenes.map((scene, i) => (
              <li key={i} className="break-words">
                <strong>
                  {i + 1}. {scene.heading}
                </strong>
                <p className="whitespace-pre-wrap">{scene.text}</p>
              </li>
            ))}
          </ol>
          {hasContent && <p className="text-warning-700">导入将覆盖当前已填写的标题与介绍；不需要可取消。</p>}
          <p>导入只把标题与正文填入本地表单，不会自动保存、上传或提交，也不会附加文件与链接。</p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={confirmed}
              disabled={disabled}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            我确认自己是该讲解的作者或已获授权，拥有将其用作参赛材料的权利。
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={reset}>
              取消导入
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!confirmed || disabled}
              onClick={() => {
                onImport({ title: candidate.file.title, description: candidate.description });
                reset();
              }}
            >
              导入到表单
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
