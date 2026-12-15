/**
 * WebAssistantInput — 输入区
 *
 * - textarea auto-resize (1-6 行)
 * - 发送按钮:右对齐,无文本时 disabled
 * - 加载中:输入框 + 发送按钮都 disabled,显示 loader
 * - 快捷键:Enter 发送 / Shift+Enter 换行
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Send, Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

interface WebAssistantInputProps {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  isSending: boolean;
  disabled?: boolean;
  placeholder?: string;
}

const MAX_HEIGHT = 160; // 约 6 行

export function WebAssistantInput({
  value,
  onChange,
  onSend,
  isSending,
  disabled,
  placeholder = '试试问: 平台有哪些 AI 课程?',
}: WebAssistantInputProps) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  // auto-resize
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    const next = Math.min(ta.scrollHeight, MAX_HEIGHT);
    ta.style.height = `${next}px`;
  }, [localValue]);

  const handleChange = (text: string) => {
    setLocalValue(text);
    onChange(text);
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (localValue.trim() && !isSending && !disabled) {
        onSend();
      }
    }
  };

  const canSend = !isSending && !disabled && localValue.trim().length > 0;

  return (
    <div
      className={cn(
        'flex items-end gap-2 p-3 border-t border-neutral-200/80',
        'bg-neutral-0',
      )}
    >
      <textarea
        ref={taRef}
        value={localValue}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={handleKey}
        placeholder={placeholder}
        disabled={disabled || isSending}
        rows={1}
        aria-label="给 AI 助手的消息"
        data-testid="chat-input"
        className={cn(
          'flex-1 resize-none px-3.5 py-2 text-base sm:text-sm',
          'rounded-xl border border-neutral-200 bg-neutral-50',
          'text-neutral-900 placeholder:text-neutral-500',
          'focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20',
          'disabled:opacity-50 disabled:cursor-not-allowed',
        )}
        style={{ minHeight: '40px' }}
      />
      <button
        type="button"
        onClick={onSend}
        disabled={!canSend}
        aria-label="发送"
        data-testid="chat-send"
        className={cn(
          'shrink-0 w-10 h-10 rounded-full',
          'flex items-center justify-center',
          'bg-brand-700 text-ink-fg',
          'hover:bg-brand-900 active:bg-brand-900',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'transition-colors',
        )}
      >
        {isSending ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Send className="w-4 h-4" />
        )}
      </button>
    </div>
  );
}
