import { useRef, useState, type ComponentProps } from 'react';
import { importDocument, ImportError } from '../lib/documentImport';

type Props = Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> & {
  value: string;
  onValue: (value: string) => void;
};

// These fields are displayed as plain text. Never upload document images or overwrite existing input.
export function DocumentTextArea({ value, onValue, ...props }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const latest = useRef({ value, onValue });
  latest.current = { value, onValue };
  async function load(file: File) {
    setBusy(true);
    setMessage('');
    try {
      const { text, missing } = await importDocument(file, { plain: true });
      if (!picker.current) return;
      const { value: current, onValue: write } = latest.current;
      const next = current.trim() ? current + '\n' + text : text;
      if ((props.maxLength && next.length > props.maxLength) || new TextEncoder().encode(next).length > 65535)
        throw new ImportError('导入后超出文字上限，请缩短文稿。');
      write(next);
      if (missing) setMessage('已提取文字，' + missing + ' 张图片仅标注位置。');
    } catch (e) {
      setMessage(e instanceof ImportError ? e.message : '无法导入，请检查文稿');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-w-0">
      <textarea
        {...props}
        value={value}
        readOnly={busy || props.readOnly}
        onChange={(event) => onValue(event.target.value)}
      />
      {!props.readOnly && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={picker}
            className="hidden"
            aria-label="选择纯文本导入文档"
            disabled={props.disabled || busy}
            type="file"
            accept=".docx,.md,.txt"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void load(file);
            }}
          />
          <button
            type="button"
            disabled={props.disabled || busy}
            onClick={() => picker.current?.click()}
            title="本地提取 Word、Markdown 或 TXT 文字"
            className="py-1 text-brand-700 hover:underline"
          >
            {busy ? '正在提取文字…' : '导入文档'}
          </button>
          {message && <span role="status">{message}</span>}
        </div>
      )}
    </div>
  );
}
