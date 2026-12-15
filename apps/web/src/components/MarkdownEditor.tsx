import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Upload } from 'lucide-react';
import { ImportError, importDocument, type DocumentSource } from '../lib/documentImport';
import { uploadsApi } from '../lib/uploadsApi';
import { MarkdownContent } from './MarkdownContent';

interface Props {
  value: string;
  onChange: (value: string, imported?: boolean) => void;
  label?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  error?: string;
  publicImages?: boolean;
  imageScope?: 'editor-image' | 'hackathon-content-image';
  onBusyChange?: (busy: boolean) => void;
}

const toolbarButton = 'rounded-lg px-2 py-1.5 text-xs hover:bg-neutral-200 disabled:opacity-40';
const inputClass = 'mt-1 block w-full rounded-lg border border-neutral-300 bg-neutral-0 p-2 text-sm';
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];

function markdownLink(image: boolean, url: string, caption: string) {
  const parsed = new URL(url, window.location.origin);
  const local =
    parsed.origin === window.location.origin ||
    (import.meta.env.DEV && ['127.0.0.1', 'localhost'].includes(parsed.hostname));
  if (
    !/^https?:$/.test(parsed.protocol) ||
    (image && parsed.protocol !== 'https:' && !local) ||
    !/^(https?:\/\/|\/(?!\/))/i.test(url.trim())
  )
    throw new Error('地址无效');
  const href =
    parsed.origin === location.origin ? parsed.pathname + parsed.search + parsed.hash : parsed.href;
  const title =
    caption
      .trim()
      .replace(/[\[\]\\]/g, '\\$&')
      .replace(/[\r\n]+/g, ' ') || (image ? '图片' : '链接');
  return (image ? '!' : '') + '[' + title + '](<' + href.replace(/>/g, '%3E') + '>)';
}

export function MarkdownEditor({
  value,
  onChange,
  label = '活动介绍',
  id,
  disabled = false,
  required = false,
  publicImages = false,
  imageScope = 'hackathon-content-image',
  placeholder,
  maxLength,
  onBusyChange,
  error: fieldError,
}: Props) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const editor = useRef<HTMLTextAreaElement>(null);
  const importer = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [attachment, setAttachment] = useState<'link' | 'image' | null>(null);
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const busy = !!status;
  const locked = disabled || busy;
  const isImage = attachment === 'image';

  useEffect(
    () => () => {
      if (pending.current) {
        pending.current.abort();
        onBusyChange?.(false);
      }
    },
    [onBusyChange],
  );

  function change(next: string, imported = false) {
    if ((maxLength && next.length > maxLength) || new TextEncoder().encode(next).length > 65535) {
      setError(maxLength ? '最多可输入 ' + maxLength + ' 个字符' : '正文过长，请缩短至 64 KB 以内');
      return false;
    }
    setError('');
    if (imported) onChange(next, true);
    else onChange(next);
    return true;
  }

  function selection() {
    const start = editor.current?.selectionStart ?? value.length;
    const end = editor.current?.selectionEnd ?? value.length;
    return { start, end, text: value.slice(start, end) };
  }

  function insert(text: string, startOffset = text.length, count = 0) {
    const { start, end } = selection();
    if (!change(value.slice(0, start) + text + value.slice(end))) return;
    setAttachment(null);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(start + startOffset, start + startOffset + count);
    });
  }

  async function readFile(source: DocumentSource, image = false, paste = false) {
    if (locked || pending.current) return;
    if (source instanceof File && !image && !/\.(docx|md|txt)$/i.test(source.name)) {
      setError('请选择 .docx、.md 或 .txt 文件，旧版 Word 请先另存为 .docx');
      return;
    }
    const range = selection();
    if (
      image &&
      source instanceof File &&
      (!publicImages || !imageTypes.includes(source.type) || !source.size || source.size > 8 * 1024 * 1024)
    ) {
      setError('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片');
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    onBusyChange?.(true);
    setStatus(image ? '图片上传中…' : '文稿导入中…');
    setError('');
    async function upload(file: File) {
      const result = await uploadsApi.upload({ scope: imageScope, file, signal: controller.signal });
      if (!result.publicUrl) throw new Error('missing URL');
      const url = new URL(result.publicUrl, location.origin);
      return url.origin === location.origin ? url.pathname : url.href;
    }
    try {
      if (image && source instanceof File) {
        const url = await upload(source);
        if (!controller.signal.aborted)
          insert(
            markdownLink(
              true,
              url,
              (isImage && caption) || range.text || source.name.replace(/\.[^.]+$/, ''),
            ),
          );
      } else {
        const { text, missing } = await importDocument(source, {
          upload: publicImages ? upload : undefined,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const next = paste
          ? value.slice(0, range.start) + text + value.slice(range.end)
          : value.trim()
            ? value + '\n\n' + text
            : text;
        if (change(next, true)) {
          setPreview(false);
          setAttachment(null);
          if (missing)
            setError(
              missing +
                ' 张插图已标出位置。' +
                (publicImages
                  ? '粘贴缺图时请撤销后导入原始 .docx，或手动补图。'
                  : '此处不公开上传图片，请补充图片链接。'),
            );
          requestAnimationFrame(() => {
            editor.current?.focus({ preventScroll: true });
            const offset = paste ? range.start + text.length : next.length;
            editor.current?.setSelectionRange(offset, offset);
          });
        }
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof ImportError
            ? error.message
            : image
              ? '图片上传失败，请重试或填写图片地址'
              : '文稿读取失败，原文已保留，请检查文档后重试',
        );
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setStatus('');
        onBusyChange?.(false);
      }
    }
  }

  function addLink() {
    try {
      insert(markdownLink(isImage, url, caption || selection().text));
    } catch {
      setError(isImage ? '请填写 HTTPS 图片地址或站内路径' : '请填写有效的网页地址');
    }
  }

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="sr-only">{label}</legend>
      <label htmlFor={fieldId} className="block text-xs font-semibold text-neutral-800">
        {label}
        {required && ' *'}
      </label>
      <div className="overflow-hidden rounded-xl border border-neutral-300 bg-neutral-0">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-neutral-200 bg-neutral-50 p-1.5">
          {[
            { label: '标题', before: '\n## ', after: '', placeholder: '标题' },
            { label: '加粗', before: '**', after: '**', placeholder: '重点文字' },
            { label: '列表', before: '\n- ', after: '', placeholder: '列表项' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={locked || preview}
              onClick={() => {
                const text = selection().text || item.placeholder;
                insert(item.before + text + item.after, item.before.length, text.length);
              }}
              className={toolbarButton}
            >
              {item.label}
            </button>
          ))}
          {(['link', 'image'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-expanded={attachment === kind && !preview}
              disabled={locked || preview}
              onClick={() => {
                setAttachment(attachment === kind ? null : kind);
                setUrl('');
                setCaption(selection().text);
                setError('');
              }}
              className={toolbarButton}
            >
              {kind === 'image' ? '图片' : '链接'}
            </button>
          ))}
          {publicImages && (
            <button
              type="button"
              className={toolbarButton + ' inline-flex items-center gap-1'}
              disabled={locked || preview}
              onClick={() => picker.current?.click()}
            >
              <ImagePlus size={14} />
              上传图片
            </button>
          )}
          <button
            type="button"
            disabled={locked}
            className={toolbarButton + ' inline-flex items-center gap-1'}
            onClick={() => importer.current?.click()}
          >
            <Upload size={13} />
            导入 Word / 文稿
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={preview}
            onClick={() => {
              setPreview(!preview);
              setAttachment(null);
            }}
            className={toolbarButton + ' ml-auto font-semibold text-brand-700'}
          >
            {preview ? '继续编辑' : '预览'}
          </button>
        </div>
        {publicImages && (
          <input
            ref={picker}
            type="file"
            className="hidden"
            aria-label="选择本地图片"
            accept={imageTypes.join(',')}
            disabled={locked}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void readFile(file, true);
            }}
          />
        )}
        <input
          ref={importer}
          type="file"
          accept=".docx,.md,.txt"
          aria-label={label === '活动介绍' ? '导入活动介绍文稿' : '导入文稿文件'}
          className="hidden"
          disabled={locked}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void readFile(file, false);
          }}
        />
        {attachment && (
          <div
            className="space-y-2 border-b border-neutral-200 p-3"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                addLink();
              }
            }}
          >
            <label className="block text-xs">
              {isImage ? '图片地址' : '链接地址'}
              <input
                value={url}
                disabled={locked}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                className={inputClass}
              />
            </label>
            <label className="block text-xs">
              {isImage ? '图片说明' : '链接文字'}
              <input
                value={caption}
                disabled={locked}
                onChange={(e) => setCaption(e.target.value)}
                className={inputClass}
              />
            </label>
            <div className="flex gap-3 text-xs">
              <button
                type="button"
                disabled={locked}
                onClick={addLink}
                className="font-semibold text-brand-700"
              >
                插入{isImage ? '图片' : '链接'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAttachment(null);
                  setError('');
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}
        {preview ? (
          <div className="min-h-32 p-4">
            {value ? (
              <MarkdownContent>{value}</MarkdownContent>
            ) : (
              <p className="text-sm text-neutral-500">尚未填写内容</p>
            )}
          </div>
        ) : (
          <textarea
            ref={editor}
            id={fieldId}
            value={value}
            disabled={disabled && !busy}
            readOnly={busy}
            required={required}
            maxLength={maxLength}
            placeholder={placeholder || '支持 Markdown'}
            aria-invalid={!!fieldError}
            aria-describedby={error || fieldError ? fieldId + '-error' : undefined}
            onChange={(event) => change(event.target.value)}
            onPaste={(event) => {
              const data = event.clipboardData;
              const files = Array.from(data.files || []);
              const html = data.getData?.('text/html') || '';
              const text = data.getData?.('text/plain') || '';
              if (html && /<(?:p|h[1-6]|img|table|li|strong|b|a|v:imagedata)\b|mso-/i.test(html)) {
                event.preventDefault();
                void readFile({ html, files, rtf: data.getData('text/rtf') }, false, true);
              } else if (files.length && (publicImages || /\.docx$/i.test(files[0].name))) {
                event.preventDefault();
                void readFile(files[0], !/\.(docx|txt|md)$/i.test(files[0].name), true);
              } else if (text.includes('\n')) {
                event.preventDefault();
                const { start, end } = selection();
                if (change(value.slice(0, start) + text + value.slice(end), true))
                  requestAnimationFrame(() =>
                    editor.current?.setSelectionRange(start + text.length, start + text.length),
                  );
              }
            }}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) event.preventDefault();
            }}
            onDrop={(event) => {
              const file = event.dataTransfer.files?.[0];
              if (file) {
                event.preventDefault();
                void readFile(file, !/\.(docx|md|txt|doc)$/i.test(file.name));
              }
            }}
            className="block min-h-32 w-full resize-y bg-transparent p-4 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500/30"
          />
        )}
      </div>
      {status ? (
        <p role="status" className="text-xs text-brand-700">
          {status}
        </p>
      ) : (
        publicImages && (
          <p className="text-xs text-neutral-600">
            支持粘贴或导入 .docx、.md、.txt。插图上传后公开可读，单张不超过 8 MB。
          </p>
        )
      )}
      {(error || fieldError) && (
        <p id={fieldId + '-error'} role="alert" className="text-xs text-danger-700">
          {error || fieldError}
        </p>
      )}
    </fieldset>
  );
}
