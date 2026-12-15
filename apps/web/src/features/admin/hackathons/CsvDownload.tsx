import { useState } from 'react';
import { Download } from 'lucide-react';
import { useToast } from '../../../components/auth/Toast';
import { extractBlobErrorMessage, getHttpStatus } from '../../../lib/apiError';
import { ADMIN_OUTLINE_BUTTON_CLASS } from '../components/AdminForm';

/** 文件名非法字符: / \ : * ? " < > | 以及控制字符 */
const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

/** 活动标题 → 文件名安全片段(非法字符替换成下划线, 空白压成一个空格) */
function toFileNameSegment(input: string): string {
  return input
    .replace(ILLEGAL_FILENAME_CHARS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[_\s]+/, '')
    .replace(/[_\s]+$/, '');
}

function todayStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function CsvDownload({ title, kind, disabled, load }: {
  title?: string;
  kind: '报名名单' | '参赛作品';
  disabled: boolean;
  load: () => Promise<Blob>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { showToast } = useToast();
  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const blob = await load();
      if (!blob?.size || /json|html/i.test(blob.type)) {
        setFailed(true);
        showToast('未收到有效的 CSV 文件，请重试', 'error');
        return;
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      try {
        link.href = url;
        link.download = `黑客松${kind}-${toFileNameSegment(title ?? '').slice(0, 50) || '黑客松'}-${todayStamp()}.csv`;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      showToast(`${kind}已导出`, 'success');
    } catch (err) {
      setFailed(true);
      const status = getHttpStatus(err);
      // 浏览器的 Blob 能读取服务端通用英文错误，权限错误始终优先给出中文处理建议。
      const message = status === 403 ? '没有导出权限（需要管理员账号）'
        : status === 401 ? '登录已过期，请重新登录后再导出'
        : await extractBlobErrorMessage(err, '导出失败，请重试');
      showToast(message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" onClick={download} aria-busy={busy} disabled={disabled || busy}
      className={`${ADMIN_OUTLINE_BUTTON_CLASS} whitespace-nowrap disabled:opacity-40`}>
      <Download className="w-4 h-4" /> {busy ? '导出中…' : failed ? '重试导出 CSV' : '按当前筛选导出 CSV'}
    </button>
  );
}
