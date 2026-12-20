/**
 * StudioDevices — Studio 设备会话管理 (M3 T16)
 *
 * 边界(docs/STUDIO_DEVICE_AUTH.md):
 *   - 当前交付是 M1 网页交接, 尚无已批准的原生授权服务器。
 *   - 本组件绝不发起登录、同意、外部跳转或令牌交换, 没有任何
 *     "创建连接" 操作 —— 只读能力 + 列出/撤销已有设备会话。
 *   - GET /api/v1/studio/capabilities 只读; 不支持 / 旧版(404) /
 *     未知协议返回时, 保留原有绑定并指引「从网页话题导入讲解」。
 *   - GET /api/v1/auth/studio-devices 需要网页登录; 即使站点暂停
 *     新设备授权 (deviceLoginEnabled=false), 已有会话仍可管理。
 *   - 设备名只按文本渲染(React 自动转义), 不展示任何 token/密钥。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { MonitorSmartphone, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/auth/Toast';
import { useAuth } from '../../lib/auth/AuthContext';
import { extractErrorMessage } from '../../lib/apiError';
import { useLocaleDate } from '../../hooks/useLocaleDate';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/cms';

/** 与 packages/shared-types/src/studio-device.ts 的 v1 线协议保持一致的本地镜像。 */
interface StudioDeviceCapabilities {
  protocolVersion: number;
  deviceLoginEnabled: boolean;
  exactReceiptsEnabled: boolean;
  newSubmissionsEnabled: boolean;
}

interface StudioDevice {
  id: string;
  deviceName: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

function parseCapabilities(raw: unknown): StudioDeviceCapabilities | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.protocolVersion !== 1) return null;
  if (
    typeof candidate.deviceLoginEnabled !== 'boolean' ||
    typeof candidate.exactReceiptsEnabled !== 'boolean' ||
    typeof candidate.newSubmissionsEnabled !== 'boolean'
  ) {
    return null;
  }
  return {
    protocolVersion: 1,
    deviceLoginEnabled: candidate.deviceLoginEnabled,
    exactReceiptsEnabled: candidate.exactReceiptsEnabled,
    newSubmissionsEnabled: candidate.newSubmissionsEnabled,
  };
}

function parseDevices(raw: unknown): StudioDevice[] | null {
  if (!Array.isArray(raw)) return null;
  const devices: StudioDevice[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return null;
    const candidate = entry as Record<string, unknown>;
    if (
      typeof candidate.id !== 'string' ||
      typeof candidate.deviceName !== 'string' ||
      !Array.isArray(candidate.scopes) ||
      candidate.scopes.some((scope) => typeof scope !== 'string') ||
      typeof candidate.createdAt !== 'string' ||
      (candidate.lastUsedAt !== null && typeof candidate.lastUsedAt !== 'string') ||
      typeof candidate.expiresAt !== 'string'
    ) {
      return null;
    }
    const lastUsedAt = candidate.lastUsedAt as string | null;
    devices.push({
      id: candidate.id,
      deviceName: candidate.deviceName,
      scopes: candidate.scopes as string[],
      createdAt: candidate.createdAt,
      lastUsedAt,
      expiresAt: candidate.expiresAt,
    });
  }
  return devices;
}

type CapsState =
  | { status: 'loading' }
  | { status: 'unsupported' }
  | { status: 'ready'; capabilities: StudioDeviceCapabilities };

/** 设备列表错误只存事实, 本地化文案在渲染阶段取 (loadDevices 保持引用稳定)。 */
type DevicesError =
  | { kind: 'bad_payload' }
  | { kind: 'load'; error: unknown };

export function StudioDevices() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();
  const { formatDateTime } = useLocaleDate();

  const userId = user?.id ?? null;
  const [caps, setCaps] = useState<CapsState>({ status: 'loading' });
  const [devices, setDevices] = useState<StudioDevice[] | null>(null);
  const [devicesError, setDevicesError] = useState<DevicesError | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<StudioDevice | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  // 账号切换 / 卸载后忽略迟到的响应
  const requestSeq = useRef(0);

  // 不依赖 t (useI18n 每次渲染都返回新函数), 保持引用稳定,
  // 否则 useEffect 每次渲染都会重新触发造成无限请求
  const loadDevices = useCallback(async (seq: number) => {
    try {
      const { data } = await api.get('/api/v1/auth/studio-devices');
      if (requestSeq.current !== seq) return;
      const parsed = parseDevices(data);
      if (parsed === null) {
        setDevices(null);
        setDevicesError({ kind: 'bad_payload' });
        return;
      }
      setDevices(parsed);
      setDevicesError(null);
    } catch (err) {
      if (requestSeq.current !== seq) return;
      setDevices(null);
      setDevicesError({ kind: 'load', error: err });
    }
  }, []);

  useEffect(() => {
    // 切换账号时先清空旧账号的数据与待确认操作
    const seq = ++requestSeq.current;
    setCaps({ status: 'loading' });
    setDevices(null);
    setDevicesError(null);
    setConfirmRevoke(null);
    setRevokingId(null);
    if (!userId) {
      setCaps({ status: 'unsupported' });
      return;
    }

    let cancelled = false;
    (async () => {
      let capabilities: StudioDeviceCapabilities | null = null;
      try {
        const { data } = await api.get('/api/v1/studio/capabilities');
        capabilities = parseCapabilities(data);
      } catch {
        // 旧版服务端(404) / 网络失败 / 未知返回一律按"不支持"处理
        capabilities = null;
      }
      if (cancelled || requestSeq.current !== seq) return;
      if (!capabilities) {
        setCaps({ status: 'unsupported' });
        return;
      }
      setCaps({ status: 'ready', capabilities });
      await loadDevices(seq);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, loadDevices]);

  const handleRetry = () => {
    const seq = requestSeq.current;
    setDevices(null);
    setDevicesError(null);
    void loadDevices(seq);
  };

  const handleRevoke = async (device: StudioDevice) => {
    const seq = requestSeq.current;
    setRevokingId(device.id);
    try {
      await api.delete(`/api/v1/auth/studio-devices/${encodeURIComponent(device.id)}`);
      if (requestSeq.current !== seq) return; // 账号已切换, 忽略旧账号的迟到完成
      setDevices((prev) => (prev ? prev.filter((item) => item.id !== device.id) : prev));
      showToast(
        t('auth.studio_devices.toast.revoked', '已撤销该设备的授权'),
        'success',
      );
    } catch (err) {
      if (requestSeq.current !== seq) return;
      showToast(
        extractErrorMessage(err, t('auth.studio_devices.toast.revoke_fail', '撤销失败,请重试')),
        'error',
      );
      throw err; // 让 ConfirmDialog 保持打开
    } finally {
      setRevokingId(null);
    }
  };

  const scopeLabel = (scope: string): string => {
    switch (scope) {
      case 'studio:self:read':
        return t('auth.studio_devices.scope.self_read', '读取账号信息');
      case 'studio:works:read':
        return t('auth.studio_devices.scope.works_read', '读取你的作品');
      case 'studio:works:submit':
        return t('auth.studio_devices.scope.works_submit', '提交作品');
      default:
        return scope;
    }
  };

  // 未登录: BindingsPage 会重定向; 独立使用时只提示, 绝不伪造登录
  if (!user) {
    return (
      <section aria-labelledby="studio-devices-heading" className="mt-8">
        <Card variant="outlined" padding="md" className="rounded-2xl border-neutral-200/80">
          <p className="text-sm text-neutral-600">
            {t('auth.studio_devices.login_required', '网页登录后可以管理已授权的 Studio 设备。')}
          </p>
        </Card>
      </section>
    );
  }

  const formatScopeList = (scopes: string[]) =>
    scopes.length > 0
      ? scopes.map(scopeLabel).join('、')
      : t('auth.studio_devices.scope.none', '无有效权限');

  return (
    <section aria-labelledby="studio-devices-heading" className="mt-8">
      <div className="mb-3 flex items-center gap-2">
        <MonitorSmartphone className="h-4 w-4 text-neutral-500" aria-hidden="true" />
        <h2 id="studio-devices-heading" className="text-sm font-semibold text-neutral-900">
          {t('auth.studio_devices.title', 'Studio 设备')}
        </h2>
      </div>

      {caps.status === 'loading' && (
        <Card variant="outlined" padding="md" className="rounded-2xl border-neutral-200/80">
          <div className="space-y-3" aria-label={t('auth.studio_devices.loading', '正在加载')}>
            <Skeleton variant="text" className="h-5 w-48" />
            <Skeleton variant="rectangle" className="h-16 w-full rounded-xl" />
          </div>
        </Card>
      )}

      {caps.status === 'unsupported' && (
        <Card variant="outlined" padding="md" className="rounded-2xl border-neutral-200/80">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-neutral-500 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-neutral-900">
                {t('auth.studio_devices.unsupported.title', '当前服务未开放 Studio 设备连接')}
              </p>
              <p className="mt-1 text-xs text-neutral-600 leading-relaxed">
                {t(
                  'auth.studio_devices.unsupported.desc',
                  '服务端尚未启用或协议不兼容,你已有的账号绑定不受影响。可以继续从网页话题导入讲解;此页面不会发起任何连接,也不会自动同步本机资料。',
                )}
              </p>
            </div>
          </div>
        </Card>
      )}

      {caps.status === 'ready' && (
        <Card variant="outlined" padding="none" className="overflow-hidden rounded-2xl border-neutral-200/80 shadow-sm">
          <div className="px-6 py-4 border-b border-neutral-200/70 bg-neutral-50/70 space-y-1">
            {!caps.capabilities.deviceLoginEnabled && (
              <p role="status" className="text-xs text-warning-700">
                {t(
                  'auth.studio_devices.paused',
                  '站点当前暂停新的 Studio 设备授权;已有设备仍可正常管理和撤销。',
                )}
              </p>
            )}
            <p className="text-xs text-neutral-500">
              {t(
                'auth.studio_devices.privacy',
                '本页面只管理已授权的设备会话,不会自动同步本机资料;原生授权需要你明确同意,你也可以拒绝。',
              )}
            </p>
          </div>

          {devicesError !== null ? (
            <div className="p-6">
              <div role="alert" className="flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="flex-1 text-sm text-danger-700">
                  {devicesError.kind === 'bad_payload'
                    ? t('auth.studio_devices.error.bad_payload', '设备列表响应不完整,请稍后重试')
                    : extractErrorMessage(
                        devicesError.error,
                        t('auth.studio_devices.error.load', '设备列表加载失败,请重试'),
                      )}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRetry}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  {t('auth.studio_devices.retry', '重试')}
                </Button>
              </div>
            </div>
          ) : devices === null ? (
            <div className="p-6 space-y-3" aria-label={t('auth.studio_devices.loading', '正在加载')}>
              <Skeleton variant="rectangle" className="h-16 w-full rounded-xl" />
              <Skeleton variant="rectangle" className="h-16 w-full rounded-xl" />
            </div>
          ) : devices.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<MonitorSmartphone className="h-6 w-6" />}
                title={t('auth.studio_devices.empty.title', '没有已连接的 Studio 设备')}
                description={t(
                  'auth.studio_devices.empty.desc',
                  '当前账号还没有授权任何 Studio 设备。之后你通过系统浏览器明确同意的设备会显示在这里;也可以继续从网页话题导入讲解。',
                )}
              />
            </div>
          ) : (
            <ul role="list" className="divide-y divide-neutral-200/70">
              {devices.map((device) => (
                <li
                  key={device.id}
                  className="px-6 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm text-neutral-900 break-all">
                        {device.deviceName}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-500 mt-0.5">
                      {t('auth.studio_devices.scopes_label', '授权能力')}
                      {' · '}
                      {formatScopeList(device.scopes)}
                    </div>
                    <div className="text-xs text-neutral-400 mt-0.5 font-mono">
                      {t('auth.studio_devices.connected_at', '连接于')}{' '}
                      {formatDateTime(device.createdAt)}
                      {' · '}
                      {device.lastUsedAt
                        ? `${t('auth.studio_devices.last_used', '上次使用')} ${formatDateTime(device.lastUsedAt)}`
                        : t('auth.studio_devices.never_used', '从未使用')}
                      {' · '}
                      {t('auth.studio_devices.expires_at', '到期')} {formatDateTime(device.expiresAt)}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmRevoke(device)}
                    disabled={revokingId !== null}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    className="text-danger-700 hover:bg-danger-100 self-start sm:self-auto"
                    aria-label={`${t('auth.studio_devices.revoke', '撤销授权')} ${device.deviceName}`}
                  >
                    {t('auth.studio_devices.revoke', '撤销授权')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={!!confirmRevoke}
        onClose={() => setConfirmRevoke(null)}
        onConfirm={async () => {
          if (confirmRevoke) await handleRevoke(confirmRevoke);
        }}
        title={t('auth.studio_devices.confirm_title', '撤销该设备的授权?')}
        description={
          confirmRevoke
            ? t(
                'auth.studio_devices.confirm_desc',
                `将撤销设备「${confirmRevoke.deviceName}」的授权(${formatScopeList(confirmRevoke.scopes)})。该设备将立即无法再访问你的账号,可之后在设备上重新授权;你的网页登录和其他设备不受影响。`,
              )
            : ''
        }
        variant="danger"
        confirmText={t('auth.studio_devices.confirm_btn', '确认撤销')}
      />
    </section>
  );
}
