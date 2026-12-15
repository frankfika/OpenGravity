import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, KeyRound, Pencil, PlugZap, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useToast } from '../../components/auth/Toast';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { QueryErrorState } from '../../components/QueryErrorState';
import { cn } from '../../lib/cn';
import { AdminPageHeader, ADMIN_CARD_CLASS, ADMIN_INPUT_CLASS } from './components/AdminForm';

interface AiConfigRow {
  id: string;
  provider: string;
  model: string;
  baseUrl: string | null;
  isActive: boolean;
  verifiedAt: string | null;
  lastVerifyError: string | null;
  apiKeyMasked: string;
}

const PRESETS = {
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  qwen: {
    label: '通义千问 / DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
  },
  siliconflow: {
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-72B-Instruct',
  },
  gemini: {
    label: 'Gemini（OpenAI 兼容接口）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
  },
  minimax: {
    label: 'MiniMax（Anthropic API）',
    baseUrl: 'https://api.minimaxi.com/anthropic',
    model: 'MiniMax-M3',
  },
} as const;

type PresetKey = keyof typeof PRESETS | 'custom';

interface AiConfigForm {
  provider: string;
  apiKey: string;
  model: string;
  baseUrl: string;
  isActive: boolean;
}

const emptyForm: AiConfigForm = {
  provider: 'openai',
  apiKey: '',
  model: PRESETS.openai.model,
  baseUrl: PRESETS.openai.baseUrl,
  isActive: true,
};

// v1.9-alpha.2 (batch-9 C-06): useApiMutation 加 onError 支持返回 true 抑制默认 toast。

// P2-1: ⌘K 面板里的「AI 运行开关 / 指标 / DLQ」命令会跳到 /admin/ai?tab=runtime,
// 之前 AdminAiPage 只读 useState('config'), 从不读 URL → 深链全部失效。
// 这里把 tab 提升为「URL 是唯一事实源」: 初始值从 ?tab= 读, 切 tab 时写回 URL,
// URL 被外部改动(前进/后退)时再同步回 state。
type TabKey = 'config' | 'runtime' | 'metrics' | 'dlq' | 'alerts';
const TAB_KEYS: readonly TabKey[] = ['config', 'runtime', 'metrics', 'dlq', 'alerts'];

export function isAdminAiTabKey(value: string | null | undefined): value is TabKey {
  return !!value && (TAB_KEYS as readonly string[]).includes(value);
}

export function AdminAiPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [preset, setPreset] = useState<PresetKey>('openai');
  const [editingProvider, setEditingProvider] = useState<string | null>(null);
  const [form, setForm] = useState<AiConfigForm>(emptyForm);
  // v1.9-alpha.2 (batch-8 C-03): 5 tab 切换, 默认「配置」。
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(isAdminAiTabKey(urlTab) ? urlTab : 'config');

  // URL 变化(深链直达 / 浏览器前进后退)→ 同步回本地 state
  useEffect(() => {
    if (isAdminAiTabKey(urlTab)) setActiveTab(urlTab);
  }, [urlTab]);

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    const next = new URLSearchParams(searchParams);
    next.set('tab', key);
    setSearchParams(next, { replace: true });
  };

  // P2-7: API 失败时 configs 默认 [] 会渲染成「尚未配置 AI 服务」,
  // 管理员会把网络故障误读成「没配过」。这里显式区分 isError。
  const {
    data: configs = [],
    isLoading,
    isError,
    error: configsError,
    refetch: refetchConfigs,
  } = useQuery({
    queryKey: ['admin-ai-config'],
    queryFn: async () => (await api.get<AiConfigRow[]>('/api/v1/admin/ai/config')).data ?? [],
  });

  const saveMutation = useApiMutation({
    mutationFn: () => api.put<AiConfigRow>('/api/v1/admin/ai/config', form),
    successMessage: '配置已加密保存，请执行 Verify 后投入使用',
    invalidateKeys: [['admin-ai-config']],
    onSuccess: () => {
      setEditingProvider(form.provider);
      setForm((current) => ({ ...current, apiKey: '' }));
      // UX-AUDIT-2026-09-11 C-20: Save 后学员侧 30s 缓存不变,需要主动 invalidate
      // capabilities + ai-personal-courses keys,否则学员最差等 30s 才看到菜单/入口变化。
      queryClient.invalidateQueries({ queryKey: ['ai-personal-courses'] });
      queryClient.invalidateQueries({ queryKey: ['ai-config'] });
    },
  });

  const verifyMutation = useApiMutation({
    mutationFn: async (provider: string) => {
      let data: { ok: boolean; sample?: string; error?: string };
      try {
        data = (await api.post<typeof data>(
          `/api/v1/admin/ai/config/${encodeURIComponent(provider)}/verify`,
        )).data;
      } finally {
        // 成功、上游验证失败或 HTTP 异常都刷新持久化的验证状态。
        await queryClient.invalidateQueries({ queryKey: ['admin-ai-config'] });
      }
      if (!data.ok) {
        throw new Error(data.error || '连接验证失败');
      }
      return data;
    },
    successMessage: '验证通过，平台 AI 功能已可使用',
    invalidateKeys: [['admin-ai-config']],
  });

  const deleteMutation = useApiMutation({
    mutationFn: (provider: string) => api.delete(`/api/v1/admin/ai/config/${encodeURIComponent(provider)}`),
    successMessage: 'AI 配置已删除',
    invalidateKeys: [['admin-ai-config']],
  });

  const choosePreset = (next: PresetKey) => {
    setPreset(next);
    if (next === 'custom') {
      setForm({ provider: 'custom', apiKey: '', model: '', baseUrl: '', isActive: true });
      return;
    }
    const selected = PRESETS[next];
    setForm({ provider: next, apiKey: '', model: selected.model, baseUrl: selected.baseUrl, isActive: true });
  };

  const edit = (row: AiConfigRow) => {
    setEditingProvider(row.provider);
    setPreset((row.provider in PRESETS ? row.provider : 'custom') as PresetKey);
    setForm({
      provider: row.provider,
      apiKey: '',
      model: row.model,
      baseUrl: row.baseUrl ?? '',
      isActive: row.isActive,
    });
  };

  const reset = () => {
    setEditingProvider(null);
    setPreset('openai');
    setForm(emptyForm);
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · AI"
        title="AI 配置"
        description={
          <>
            平台统一支持 OpenAI-compatible、Anthropic、Gemini 和 Ollama API。Key 由管理员在这里填写并加密入库，不从业务配置文件读取。
            保存后必须 Verify；验证通过的 active 配置才会用于课程、学位和全局 AI 助手。
            <br />
            紧急时可在「运行开关」临时关闭平台 Provider 预算（BYOK 不受影响）。
          </>
        }
      />

      <Tabs<'config' | 'runtime' | 'metrics' | 'dlq' | 'alerts'>
        value={activeTab}
        onChange={handleTabChange}
        ariaLabel="AI 运维"
        className="flex flex-wrap gap-1.5 border-b border-neutral-200/80 pb-3 mb-6"
        itemClassName={(_item, active) =>
          cn(
            'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors',
            active
              ? 'bg-neutral-900 text-neutral-0'
              : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70',
          )
        }
        items={[
          { key: 'config', label: '配置' },
          { key: 'runtime', label: '运行开关' },
          { key: 'metrics', label: '指标' },
          { key: 'dlq', label: 'DLQ' },
          { key: 'alerts', label: '告警' },
        ]}
        idPrefix="admin-ai"
      />

      <TabPanel value={activeTab} tabKey="config" idPrefix="admin-ai" keepMounted>
      <div className="space-y-6">
      <section className={`${ADMIN_CARD_CLASS} p-6`}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-semibold text-neutral-900">当前配置</h3>
          <span className="text-xs text-neutral-500">Key 永远只显示末 4 位</span>
        </div>
        {isError ? (
          <QueryErrorState
            error={configsError}
            onRetry={() => void refetchConfigs()}
            title="加载 AI 配置失败"
            description="未能读取 AI 服务配置，请检查网络后重试。"
            className="border-0 py-8"
          />
        ) : isLoading ? (
          <p className="text-sm text-neutral-500">加载中…</p>
        ) : configs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/50 p-6 text-sm text-neutral-500">
            尚未配置 AI 服务。请在下方选择预设或填写自定义 OpenAI-compatible 接口。
          </div>
        ) : (
          <div className="space-y-3">
            {configs.map((row) => (
              <article key={row.id} className="rounded-xl border border-neutral-200/80 bg-neutral-50/40 p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-semibold text-neutral-900">{PRESETS[row.provider as keyof typeof PRESETS]?.label ?? row.provider}</strong>
                      {row.isActive && (
                        <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-[11px] font-semibold text-brand-900">
                          Active
                        </span>
                      )}
                      {row.verifiedAt ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2.5 py-0.5 text-[11px] font-semibold text-success-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-warning-100 px-2.5 py-0.5 text-[11px] font-semibold text-warning-700">
                          <CircleAlert className="h-3.5 w-3.5" /> 待验证
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 break-all font-mono text-xs text-neutral-600">{row.baseUrl}</p>
                    <p className="mt-1 font-mono text-xs text-neutral-800">{row.model} · {row.apiKeyMasked}</p>
                    {row.verifiedAt && <p className="mt-1 text-xs text-neutral-500">验证时间：{new Date(row.verifiedAt).toLocaleString()}</p>}
                    {row.lastVerifyError && <p className="mt-2 text-xs text-danger-700">上次验证失败：{row.lastVerifyError}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => verifyMutation.mutate(row.provider)}
                      disabled={verifyMutation.isPending}
                      className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition-colors disabled:opacity-50"
                    >
                      <PlugZap className="h-3.5 w-3.5" /> Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => edit(row)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" /> 编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`确认删除 ${row.provider} 配置？`)) deleteMutation.mutate(row.provider);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-danger-500/30 bg-danger-100 px-3.5 py-1.5 text-xs font-semibold text-danger-700 hover:bg-danger-500 hover:text-ink-fg transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> 删除
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <form onSubmit={(event) => {
        event.preventDefault();
        if (!editingProvider && form.apiKey.trim().length < 8) {
          showToast('请输入有效的 API Key', 'error');
          return;
        }
        if (!form.provider.trim() || !form.model.trim() || !form.baseUrl.trim()) {
          showToast('Provider、Base URL 和 Model 都不能为空', 'error');
          return;
        }
        saveMutation.mutate();
      }} className={`${ADMIN_CARD_CLASS} p-6`}>
        <div className="flex items-center gap-2 mb-5">
          <KeyRound className="h-4 w-4 text-brand-900" />
          <h3 className="text-base font-semibold text-neutral-900">{editingProvider ? `编辑 ${editingProvider}` : '新增 AI 配置'}</h3>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block md:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-neutral-700">服务预设</span>
            <select value={preset} onChange={(event) => choosePreset(event.target.value as PresetKey)} disabled={!!editingProvider}
              className={ADMIN_INPUT_CLASS}>
              {Object.entries(PRESETS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
              <option value="custom">自定义 OpenAI-compatible 服务</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-neutral-700">Provider ID</span>
            <input value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value.toLowerCase() })}
              disabled={!!editingProvider || preset !== 'custom'} placeholder="my-provider"
              className={cn(ADMIN_INPUT_CLASS, 'font-mono')} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-neutral-700">Model</span>
            <input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} placeholder="model-name"
              className={cn(ADMIN_INPUT_CLASS, 'font-mono')} />
          </label>
          <label className="block md:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-neutral-700">Base URL</span>
            <input value={form.baseUrl} onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
              placeholder="https://api.example.com/v1" className={cn(ADMIN_INPUT_CLASS, 'font-mono')} />
            <span className="mt-1.5 block text-xs text-neutral-500">
              {form.provider === 'minimax' ? 'MiniMax 会请求 Base URL + /v1/messages' : '兼容接口会请求 Base URL + /chat/completions'}
            </span>
          </label>
          <label className="block md:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-neutral-700">
              API Key {editingProvider && <span className="text-neutral-500 font-normal">（留空保留原 Key）</span>}
            </span>
            <input type="password" value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
              placeholder="sk-..." autoComplete="new-password" className={cn(ADMIN_INPUT_CLASS, 'font-mono')} />
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700 md:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="rounded border-neutral-300" />
            保存为平台 active 配置（同一时间只允许一个）
          </label>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" disabled={saveMutation.isPending}
            className="rounded-full bg-brand-700 px-5 py-2.5 text-xs sm:text-sm font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors disabled:opacity-50">
            {saveMutation.isPending ? '保存中…' : editingProvider ? '保存修改' : '加密保存'}
          </button>
          {editingProvider && (
            <button type="button" onClick={reset} className="rounded-full border border-neutral-200 bg-neutral-0 px-5 py-2.5 text-xs sm:text-sm font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors">
              取消
            </button>
          )}
        </div>
      </form>
      </div>
      </TabPanel>

      {/* v1.9-alpha.2 (batch-8 C-03): 其余 4 tab panel */}
      {/* keepMounted (D4): 切 tab 不丢面板状态(DLQ 游标/指标窗口/告警结果/表单编辑) */}
      <TabPanel value={activeTab} tabKey="runtime" idPrefix="admin-ai" keepMounted>
        <RuntimeControlTab showToast={showToast} queryClient={queryClient} />
      </TabPanel>
      <TabPanel value={activeTab} tabKey="metrics" idPrefix="admin-ai" keepMounted>
        <MetricsTab />
      </TabPanel>
      <TabPanel value={activeTab} tabKey="dlq" idPrefix="admin-ai" keepMounted>
        <DlqTab />
      </TabPanel>
      <TabPanel value={activeTab} tabKey="alerts" idPrefix="admin-ai" keepMounted>
        <AlertsTab />
      </TabPanel>
    </div>
  );
}
// ============================================================================
// v1.9-alpha.2 (batch-8 C-03): 4 个 tab 的 panel 子组件
// ============================================================================

// 与 prisma model AiRuntimeControl (schema.prisma:1540) 字段一一对应
interface RuntimeControlState {
  personalCoursesDisabled: boolean;
  disabledReason: string | null;
  disabledAt: string | null;
  platformProviderBudgetDisabled: boolean;
  platformBudgetDisabledAt: string | null;
  updatedAt: string;
}

function RuntimeControlTab({
  showToast,
  queryClient,
}: {
  showToast: (msg: string, variant: 'success' | 'error' | 'info' | 'warning', duration?: number) => void;
  queryClient: ReturnType<typeof useQueryClient>;
}) {
  const query = useQuery<RuntimeControlState>({
    queryKey: ['admin-ai-runtime-control'],
    queryFn: async () => {
      const { data } = await api.get<RuntimeControlState>('/api/v1/admin/ai-operations/runtime-control');
      return data;
    },
  });

  const [personalDisabled, setPersonalDisabled] = useState(false);
  const [personalReason, setPersonalReason] = useState('');
  const lastSynced = useRef<string | null>(null);
  // D3: 两个开关共用同一行记录,任一 PATCH 都会 bump row.updatedAt。
  // 本地有未保存编辑时跳过同步,否则点「平台预算」会把个人课程的勾选和原因清掉。
  const dirty = useRef(false);
  if (query.data && lastSynced.current !== query.data.updatedAt && !dirty.current) {
    lastSynced.current = query.data.updatedAt;
    setPersonalDisabled(query.data.personalCoursesDisabled);
    setPersonalReason(query.data.disabledReason ?? '');
  }

  const handleStale = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 409) {
      showToast('运行时控制已被他人修改，请重新确认当前状态', 'error');
      dirty.current = false; // 丢弃本地编辑,让 refetch 的结果落回表单
      queryClient.invalidateQueries({ queryKey: ['admin-ai-runtime-control'] });
      return true;
    }
    return false;
  };

  const personalMutation = useApiMutation<RuntimeControlState, void>({
    mutationFn: async () =>
      (
        await api.patch<RuntimeControlState>(
          '/api/v1/admin/ai-operations/runtime-control/personal-courses',
          {
            disabled: personalDisabled,
            reason: personalDisabled ? personalReason : undefined,
            expectedUpdatedAt: query.data?.updatedAt,
          },
        )
      ).data,
    successMessage: personalDisabled ? '已临时关闭 AI 个人课程' : '已恢复 AI 个人课程',
    invalidateKeys: [['admin-ai-runtime-control'], ['chat-capabilities'], ['ai-personal-courses']],
    onSuccess: () => {
      dirty.current = false;
    },
    onError: handleStale,
  });

  const budgetMutation = useApiMutation<RuntimeControlState, void>({
    mutationFn: async () =>
      (
        await api.patch<RuntimeControlState>(
          '/api/v1/admin/ai-operations/runtime-control/platform-budget',
          {
            disabled: !query.data?.platformProviderBudgetDisabled, // toggle: 翻转当前状态
            expectedUpdatedAt: query.data?.updatedAt,
          },
        )
      ).data,
    successMessage: query.data?.platformProviderBudgetDisabled ? '已恢复平台 Provider 预算' : '已临时关闭平台 Provider 预算',
    invalidateKeys: [['admin-ai-runtime-control'], ['chat-capabilities'], ['ai-personal-courses']],
    onError: handleStale,
  });

  if (query.isLoading) return <p className="text-sm text-neutral-500" data-testid="runtime-loading">加载中…</p>;
  if (query.error || !query.data) return <p className="text-sm text-danger-700" data-testid="runtime-error">加载失败,请刷新重试</p>;

  const confirm = (msg: string) => window.confirm(msg);

  return (
    <div className="space-y-4" data-testid="runtime-tab">
      <p className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 text-xs sm:text-sm text-neutral-600 leading-relaxed">
        保存后会 invalidate 学员侧 capability 缓存(<code className="font-mono text-neutral-800">chat-capabilities</code> /
        <code className="font-mono text-neutral-800">ai-personal-courses</code>)。学员浏览器自身另有 30–60s staleTime,因此
        <strong className="font-semibold text-neutral-900">最迟下一次 capability 查询生效</strong>,不是瞬时。所有 PATCH 必须带当前
        <code className="font-mono text-neutral-800"> updatedAt</code>,遇 409 表示已被并发修改,请重新确认。
      </p>

      <section className={`${ADMIN_CARD_CLASS} p-6`}>
        <h3 className="text-base font-semibold text-neutral-900 mb-2">AI 个人课程</h3>
        <p className="text-xs text-neutral-500 mb-4 leading-relaxed">
          关闭后学员菜单与 /ai-courses 入口消失,已生成内容保留;进行中的生成/辅导调用会以
          503 <code className="font-mono text-neutral-700">AI_PERSONAL_COURSES_DISABLED</code> 失败,恢复后可重试。BYOK chat 不受影响。
        </p>
        <label className="flex items-center gap-2 mb-3">
          <input
            type="checkbox"
            checked={personalDisabled}
            onChange={(e) => {
              dirty.current = true;
              setPersonalDisabled(e.target.checked);
            }}
            data-testid="runtime-personal-toggle"
          />
          <span className="text-sm text-neutral-800">临时关闭 AI 个人课程</span>
        </label>
        {personalDisabled && (
          <label className="block mb-4">
            <span className="block text-xs font-medium text-neutral-700 mb-1.5">关闭原因 (≤300 字)</span>
            <textarea
              value={personalReason}
              onChange={(e) => {
                dirty.current = true;
                setPersonalReason(e.target.value);
              }}
              maxLength={300}
              rows={3}
              className={cn(ADMIN_INPUT_CLASS, 'resize-y')}
              data-testid="runtime-personal-reason"
            />
          </label>
        )}
        <button
          type="button"
          disabled={personalMutation.isPending || !query.data}
          onClick={() => {
            if (personalDisabled && !confirm('确认临时关闭 AI 个人课程?学员侧最迟 30–60s 生效,进行中的生成会 503 失败。')) return;
            personalMutation.mutate();
          }}
          className="rounded-full bg-brand-700 px-5 py-2 text-xs font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors disabled:opacity-50"
          data-testid="runtime-personal-submit"
        >
          保存
        </button>
      </section>

      <section className={`${ADMIN_CARD_CLASS} p-6`}>
        <h3 className="text-base font-semibold text-neutral-900 mb-2">平台 Provider 预算</h3>
        <p className="text-xs text-neutral-500 mb-4 leading-relaxed">
          关闭后无 BYOK 配置的用户 chat 返回 429 <code className="font-mono text-neutral-700">AI_PLATFORM_BUDGET_DISABLED</code>,
          BYOK 不受影响。
        </p>
        <p className="text-sm text-neutral-700 mb-4" data-testid="runtime-budget-status">
          当前状态:{' '}
          <span
            className={
              query.data.platformProviderBudgetDisabled
                ? 'rounded-full bg-danger-100 px-2.5 py-0.5 text-[11px] font-semibold text-danger-700'
                : 'rounded-full bg-success-100 px-2.5 py-0.5 text-[11px] font-semibold text-success-700'
            }
          >
            {query.data.platformProviderBudgetDisabled ? '已关闭' : '开启中'}
          </span>
        </p>
        <button
          type="button"
          disabled={budgetMutation.isPending || !query.data}
          onClick={() => {
            if (
              !query.data.platformProviderBudgetDisabled &&
              !confirm('确认临时关闭平台 Provider 预算?无 BYOK 学员的 chat 将返回 429。')
            )
              return;
            budgetMutation.mutate();
          }}
          className="rounded-full bg-brand-700 px-5 py-2 text-xs font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors disabled:opacity-50"
          data-testid="runtime-budget-submit"
        >
          {query.data.platformProviderBudgetDisabled ? '恢复平台 Provider 预算' : '临时关闭平台 Provider 预算'}
        </button>
      </section>

      <p className="text-xs text-neutral-500">
        最后修改时间: {new Date(query.data.updatedAt).toLocaleString()}
      </p>
    </div>
  );
}

// 与 apps/api/src/modules/ai-operations/ai-operations.types.ts AiOperationsMetrics 一一对应
interface MetricsResponse {
  sampledAt: string;
  windowMinutes: number;
  queue: {
    pendingDispatch: number;
    queued: number;
    running: number;
    oldestQueuedAgeSeconds: number | null;
    stranded: number;
  };
  failures: {
    finalFailed: number;
    retried: number;
    providerErrors: number;
    providerRequests: number;
    providerErrorRate: number;
  };
  worker: { status: 'ok' | 'degraded' | 'disabled'; ageSeconds: number | null; reason?: string };
  cost: {
    periodKey: string;
    settledUsd: number;
    reservedUsd: number;
    budgetUsd: number;
    budgetUsedPercent: number;
    settledTokens: number;
    reservedTokens: number;
  };
}

function formatSeconds(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
}

function MetricsTab() {
  const [windowMinutes, setWindowMinutes] = useState(60);
  const query = useQuery<MetricsResponse>({
    queryKey: ['admin-ai-metrics', windowMinutes],
    queryFn: async () => {
      const { data } = await api.get<MetricsResponse>('/api/v1/admin/ai-operations/metrics', {
        params: { windowMinutes },
      });
      return data;
    },
  });

  const data = query.data;

  return (
    <div className="space-y-4" data-testid="metrics-tab">
      <div className="flex gap-2" role="group" aria-label="时间窗口">
        {([60, 1440] as const).map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => setWindowMinutes(w)}
            data-testid={`metrics-window-${w}`}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              windowMinutes === w
                ? 'bg-neutral-900 text-neutral-0'
                : 'border border-neutral-200 bg-neutral-0 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {w === 60 ? '最近 1 小时' : '最近 24 小时'}
          </button>
        ))}
      </div>

      {query.isLoading && <p className="text-sm text-neutral-500" data-testid="metrics-loading">加载中…</p>}
      {query.error && <p className="text-sm text-danger-700" data-testid="metrics-error">加载失败,请刷新重试</p>}

      {data && (
        <div className="space-y-6" data-testid="metrics-grid">
          <section>
            <h3 className="text-xs font-semibold text-neutral-500 mb-2.5">队列</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard label="待派发" value={data.queue.pendingDispatch} />
              <MetricCard label="排队中" value={data.queue.queued} />
              <MetricCard label="执行中" value={data.queue.running} />
              <MetricCard label="最老排队" value={formatSeconds(data.queue.oldestQueuedAgeSeconds)} />
              <MetricCard label="滞留任务" value={data.queue.stranded} />
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold text-neutral-500 mb-2.5">
              失败（窗口 {data.windowMinutes} 分钟）
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard label="最终失败" value={data.failures.finalFailed} />
              <MetricCard label="重试" value={data.failures.retried} />
              <MetricCard label="Provider 错误" value={data.failures.providerErrors} />
              <MetricCard label="Provider 请求" value={data.failures.providerRequests} />
              <MetricCard label="Provider 错误率" value={`${(data.failures.providerErrorRate * 100).toFixed(1)}%`} />
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold text-neutral-500 mb-2.5">Worker 心跳</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard label="状态" value={data.worker.status} />
              <MetricCard label="心跳年龄" value={formatSeconds(data.worker.ageSeconds)} />
            </div>
            {data.worker.reason && <p className="mt-2 text-xs text-warning-700">{data.worker.reason}</p>}
          </section>

          <section>
            <h3 className="text-xs font-semibold text-neutral-500 mb-2.5">
              成本（{data.cost.periodKey}）
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard label="已结算" value={`$${data.cost.settledUsd.toFixed(2)}`} />
              <MetricCard label="已预留" value={`$${data.cost.reservedUsd.toFixed(2)}`} />
              <MetricCard label="日预算" value={data.cost.budgetUsd > 0 ? `$${data.cost.budgetUsd.toFixed(2)}` : '未配置'} />
              <MetricCard label="预算使用" value={`${data.cost.budgetUsedPercent.toFixed(1)}%`} />
              <MetricCard label="结算 tokens" value={data.cost.settledTokens} />
              <MetricCard label="预留 tokens" value={data.cost.reservedTokens} />
            </div>
          </section>

          <p className="text-xs text-neutral-500">采样时间: {new Date(data.sampledAt).toLocaleString()}</p>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className={`${ADMIN_CARD_CLASS} p-4`} data-testid={`metric-${label}`}>
      <div className="text-xs font-medium text-neutral-500 mb-1">{label}</div>
      <div className="text-2xl font-bold text-neutral-900 tabular-nums">{value}</div>
    </div>
  );
}

// 与 ai-operations.service.ts listDlq() select 字段一一对应（不返回 prompt/正文）
interface DlqRow {
  id: string;
  projectId: string;
  userId: string;
  type: string;
  errorCode: string | null;
  manualRetries: number;
  queueAttempts: number;
  finishedAt: string | null;
  createdAt: string;
}

interface DlqResponse {
  items: DlqRow[];
  nextCursor: string | null;
}

function DlqTab() {
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState<string | null>(null);
  const query = useQuery<DlqResponse>({
    queryKey: ['admin-ai-dlq', cursor],
    queryFn: async () => {
      const { data } = await api.get<DlqResponse>('/api/v1/admin/ai-operations/dlq', {
        params: { cursor: cursor ?? undefined, limit: 20 },
      });
      return data;
    },
  });

  const replayMutation = useApiMutation<unknown, string>({
    mutationFn: (jobId: string) => api.post(`/api/v1/admin/ai-operations/dlq/${encodeURIComponent(jobId)}/replay`),
    successMessage: 'Replay 已提交(202)',
    invalidateKeys: [['admin-ai-dlq']],
    onError: () => {
      // 404 (任务已不是最终失败) / 409 (状态变化) 都不是 5xx: 列表必须重取,否则 UI 停留在陈旧状态
      queryClient.invalidateQueries({ queryKey: ['admin-ai-dlq'] });
      return false; // 默认 toast 直接展示后端 message
    },
  });

  return (
    <div className="space-y-4" data-testid="dlq-tab">
      {query.isLoading && <p className="text-sm text-neutral-500" data-testid="dlq-loading">加载中…</p>}
      {query.error && <p className="text-sm text-danger-700" data-testid="dlq-error">加载失败</p>}
      {query.data && (
        <>
          {query.data.items.length === 0 ? (
            <div className={`${ADMIN_CARD_CLASS} p-10 text-center text-sm text-neutral-500`} data-testid="dlq-empty">
              DLQ 暂无任务
            </div>
          ) : (
            <div className="space-y-3" data-testid="dlq-list">
              {query.data.items.map((row) => (
                <article key={row.id} className={`${ADMIN_CARD_CLASS} p-4 flex flex-wrap items-start justify-between gap-3`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="font-mono text-xs font-semibold text-neutral-900" data-testid={`dlq-row-${row.id}`}>{row.id}</strong>
                      <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">{row.type}</span>
                      {row.errorCode && (
                        <span className="rounded-full bg-danger-100 px-2.5 py-0.5 text-[11px] font-semibold text-danger-700 font-mono">
                          {row.errorCode}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-neutral-500">
                      失败时间: {row.finishedAt ? new Date(row.finishedAt).toLocaleString() : '—'}
                      {' · '}重试 手动 {row.manualRetries} / 队列 {row.queueAttempts}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`确认 Replay ${row.id}?将按原任务用户预算创建新执行。`)) replayMutation.mutate(row.id);
                    }}
                    disabled={replayMutation.isPending}
                    data-testid={`dlq-replay-${row.id}`}
                    className="rounded-full border border-neutral-200 bg-neutral-0 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-900 hover:text-neutral-0 hover:border-neutral-900 transition-colors disabled:opacity-50"
                  >
                    Replay
                  </button>
                </article>
              ))}
            </div>
          )}
          <div className="flex justify-between items-center pt-3 border-t border-neutral-200/80">
            <button
              type="button"
              disabled={!cursor}
              onClick={() => setCursor(null)}
              data-testid="dlq-first"
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              首页
            </button>
            <button
              type="button"
              disabled={!query.data.nextCursor}
              onClick={() => setCursor(query.data?.nextCursor ?? null)}
              data-testid="dlq-next"
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// 与 ai-operations-alert.service.ts evaluate() 返回值一一对应
interface AlertEvaluation {
  sent: boolean;
  reasons: string[];
  metrics: MetricsResponse;
}

function AlertsTab() {
  const evaluateMutation = useApiMutation<AlertEvaluation, void>({
    mutationFn: async () =>
      (await api.post<AlertEvaluation>('/api/v1/admin/ai-operations/alerts/evaluate')).data,
    successMessage: '评估完成',
  });

  const result = evaluateMutation.data;

  return (
    <div className={`${ADMIN_CARD_CLASS} p-6 space-y-4`} data-testid="alerts-tab">
      <p className="text-sm text-neutral-600 leading-relaxed">
        点击下方按钮执行一次评估。评估结果原样展示(<code className="font-mono text-neutral-800">sent</code> 为 false 表示未触发阈值,
        或未配置 <code className="font-mono text-neutral-800">AI_OPS_ALERT_WEBHOOK</code>,或仍在冷却窗口内)。
      </p>
      <button
        type="button"
        onClick={() => evaluateMutation.mutate()}
        disabled={evaluateMutation.isPending}
        data-testid="alerts-evaluate"
        className="rounded-full bg-brand-700 px-5 py-2 text-xs font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors disabled:opacity-50"
      >
        {evaluateMutation.isPending ? '评估中…' : '评估告警'}
      </button>

      {result && (
        <div className="space-y-3 pt-2" data-testid="alerts-list">
          {result.reasons.length === 0 ? (
            <p className="rounded-xl bg-success-100 px-4 py-3 text-sm font-medium text-success-700" data-testid="alerts-empty">
              无告警:所有阈值均未触发
            </p>
          ) : (
            <>
              <p className="text-sm text-neutral-700" data-testid="alerts-sent">
                投递状态: {result.sent ? '已投递 webhook' : '未投递(无 webhook 或冷却中)'}
              </p>
              <ul className="space-y-2">
                {result.reasons.map((reason) => (
                  <li
                    key={reason}
                    data-testid={`alert-${reason}`}
                    className="rounded-xl border border-warning-500/30 bg-warning-100 px-3.5 py-2.5 font-mono text-xs text-warning-700"
                  >
                    {reason}
                  </li>
                ))}
              </ul>
            </>
          )}
          <details className="text-xs text-neutral-600">
            <summary className="cursor-pointer font-semibold text-neutral-700 hover:text-neutral-900">采样指标</summary>
            <pre className="mt-2 rounded-xl bg-neutral-50 border border-neutral-200/80 p-3 whitespace-pre-wrap break-all font-mono text-[11px]">{JSON.stringify(result.metrics, null, 2)}</pre>
          </details>
        </div>
      )}
    </div>
  );
}
