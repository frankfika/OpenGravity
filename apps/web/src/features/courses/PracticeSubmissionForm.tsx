import { DocumentTextArea } from '../../components/DocumentTextArea';
/**
 * PracticeSubmissionForm — 实践项目「成果提交」表单 (P1-3)
 *
 * 背景:
 *   手册 F-18 要求「支持提交 GitHub / 在线演示 / 说明」, 契约
 *   `CompletePracticeRequest` 里也早就有 `submissionUrl` / `notes` 两个字段,
 *   但前端从来没读过 —— 实践项目卡上只有「开始实践」「标记完成」两个按钮,
 *   学员的代码/演示链接无处可放, 老师也看不到成果。
 *
 * 设计:
 *   - 成果链接与说明都可留空: 全空提交 = 原来的「标记完成」(不破坏既有行为)。
 *   - 填了链接就必须合法(http/https 绝对地址), 否则就地报错, 不发请求。
 *   - 纯受控组件 + 内部 state, 由父组件通过 onSubmit 拿到 payload。
 */
import { useId, useState } from 'react';
import { Send } from 'lucide-react';

export interface PracticeSubmissionPayload {
  submissionUrl?: string;
  notes?: string;
}

/**
 * 校验成果链接。
 *
 * @returns null = 通过; 非 null = 面向用户的中文错误文案
 */
export function validateSubmissionUrl(raw: string): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null; // 没填不算错
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return '链接格式不正确，请填写完整 URL（例如 https://github.com/you/project）';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '链接必须以 http:// 或 https:// 开头';
  }
  if (!parsed.hostname) {
    return '链接缺少有效域名，请检查是否输错';
  }
  // 允许 localhost(本地演示), 其余没有点的 hostname 视为输错
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return '链接缺少有效域名，请检查是否输错';
  }
  return null;
}

interface PracticeSubmissionFormProps {
  /** 项目标题 —— 用于 aria-label, 让多个项目卡里的表单互相可区分 */
  projectTitle: string;
  defaultUrl?: string | null;
  defaultNotes?: string | null;
  submitting?: boolean;
  onSubmit: (payload: PracticeSubmissionPayload) => void;
}

export function PracticeSubmissionForm({
  projectTitle,
  defaultUrl = '',
  defaultNotes = '',
  submitting = false,
  onSubmit,
}: PracticeSubmissionFormProps) {
  const urlId = useId();
  const notesId = useId();
  const errorId = useId();
  const [url, setUrl] = useState(defaultUrl ?? '');
  const [notes, setNotes] = useState(defaultNotes ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUrl = url.trim();
    const trimmedNotes = notes.trim();
    const error = validateSubmissionUrl(trimmedUrl);
    setUrlError(error);
    if (error) return;
    onSubmit({
      ...(trimmedUrl ? { submissionUrl: trimmedUrl } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    });
  };

  return (
    <form
      className="w-full space-y-2.5"
      onSubmit={handleSubmit}
      // noValidate: 关掉浏览器原生的 type="url" 约束校验 ——
      // 原生提示是浏览器本地化文案(且会直接吞掉 submit 事件, 我们的中文错误提示就弹不出来),
      // 这里统一由 validateSubmissionUrl 给中文文案。
      noValidate
      aria-label={`${projectTitle} 成果提交`}
    >
      <div>
        <label htmlFor={urlId} className="block text-xs font-medium text-neutral-700 mb-1">
          成果链接（GitHub / 在线演示）
        </label>
        <input
          id={urlId}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (urlError) setUrlError(null);
          }}
          placeholder="https://github.com/you/project"
          aria-invalid={urlError ? true : undefined}
          aria-describedby={urlError ? errorId : undefined}
          className="w-full rounded-xl border border-neutral-200 bg-neutral-0 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors"
        />
        {urlError && (
          <p id={errorId} role="alert" className="mt-1 text-xs text-danger-700">
            {urlError}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={notesId} className="block text-xs font-medium text-neutral-700 mb-1">
          成果说明
        </label>
        <DocumentTextArea
          id={notesId}
          value={notes}
          onValue={setNotes}
          rows={2}
          placeholder="简单说明你做了什么、踩了哪些坑…"
          className="w-full rounded-xl border border-neutral-200 bg-neutral-0 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors resize-y"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-4 text-xs font-semibold hover:bg-brand-900 transition-colors disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          提交成果并标记完成
        </button>
        <span className="text-[11px] text-neutral-500">链接与说明都可留空</span>
      </div>
    </form>
  );
}
