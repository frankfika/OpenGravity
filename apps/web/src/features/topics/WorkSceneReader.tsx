import { useEffect, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import type { TopicScene } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { validateWorkScenes } from './topicWorkUtils';

interface WorkSceneReaderProps {
  scenes: TopicScene[] | unknown;
  readerKey: string;
  label?: string;
}

export function WorkSceneReader({ scenes, readerKey, label = '作品场景阅读' }: WorkSceneReaderProps) {
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [readerKey]);

  const checked = validateWorkScenes(scenes);
  if (checked.valid === false) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-danger-500/40 bg-danger-100 p-4 text-sm text-danger-700"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">播放失败</p>
            <p className="mt-1 break-words">{checked.reason} 请切换其他作品或联系管理员检查。</p>
          </div>
        </div>
      </div>
    );
  }

  const validScenes = checked.scenes;
  const total = validScenes.length;
  const safeIndex = Math.min(Math.max(page, 0), total - 1);
  const current = validScenes[safeIndex];

  function goPrev() {
    setPage(prev => Math.max(0, prev - 1));
  }

  function goNext() {
    setPage(prev => Math.min(total - 1, prev + 1));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.key === 'ArrowLeft') {
      if (safeIndex > 0) {
        event.preventDefault();
        goPrev();
      }
    } else if (event.key === 'ArrowRight') {
      if (safeIndex < total - 1) {
        event.preventDefault();
        goNext();
      }
    }
  }

  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
        <span className="text-xs font-medium text-neutral-600" aria-live="polite">
          第 {safeIndex + 1} / {total} 页
        </span>
        <span className="text-xs text-neutral-500">纯文本场景 · 支持方向键翻页</span>
      </div>

      <article className="py-4">
        <h4 className="break-words text-base font-semibold text-neutral-900 sm:text-lg">
          {current.heading}
        </h4>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-800 sm:text-base">
          {current.text}
        </p>
      </article>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<ChevronLeft size={16} aria-hidden="true" />}
          disabled={safeIndex === 0}
          onClick={goPrev}
        >
          上一页
        </Button>
        <Button
          variant="secondary"
          size="sm"
          rightIcon={<ChevronRight size={16} aria-hidden="true" />}
          disabled={safeIndex >= total - 1}
          onClick={goNext}
        >
          下一页
        </Button>
      </div>
    </div>
  );
}
