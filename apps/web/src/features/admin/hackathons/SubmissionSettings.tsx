import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { Save } from 'lucide-react';
import type { HackathonSubmissionConfig } from '@secondplanet/shared-types';
import { AdminField, ADMIN_ACTION_BUTTON_CLASS } from '../components/AdminForm';

const FIELDS = [
  { key: 'demoUrl', label: 'Demo 链接' },
  { key: 'repoUrl', label: '代码仓库链接' },
  { key: 'videoUrl', label: '视频链接' },
  { key: 'attachments', label: '网盘材料' },
] as const;

export function defaultSubmissionConfig(): HackathonSubmissionConfig {
  return {
    enabled: true,
    fields: {
      demoUrl: { enabled: true, required: false },
      repoUrl: { enabled: true, required: false },
      videoUrl: { enabled: true, required: false },
      attachments: { enabled: true, required: false },
    },
  };
}

interface Props {
  config: HackathonSubmissionConfig;
  deadline: string;
  requirements: string;
  saving: boolean;
  onBusyChange?: (busy: boolean) => void;
  onConfigChange: (config: HackathonSubmissionConfig) => void;
  onDeadlineChange: (value: string) => void;
  onRequirementsChange: (value: string) => void;
  onSave: () => void;
}

export function SubmissionSettings({ config, deadline, requirements, saving, onBusyChange, onConfigChange, onDeadlineChange, onRequirementsChange, onSave }: Props) {
  function updateField(key: keyof HackathonSubmissionConfig['fields'], enabled: boolean, required: boolean) {
    onConfigChange({ ...config, fields: { ...config.fields, [key]: { enabled, required: enabled && required } } });
  }

  return (
    <div className="space-y-5">
      <label className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
        <input type="checkbox" checked={config.enabled} onChange={(event) => onConfigChange({ ...config, enabled: event.target.checked })} />
        开启作品提交
      </label>
      {config.enabled && (
        <>
          <p className="text-xs text-neutral-600">作品标题和作品介绍始终必填。以下材料可按活动要求设置，必填项在正式提交时检查。网盘材料由参赛者填写分享链接及提取码。</p>
          <div className="rounded-xl border border-neutral-200 overflow-hidden">
            <div className="grid grid-cols-[1fr_4rem_4rem] gap-3 bg-neutral-50 px-4 py-3 text-xs text-neutral-500"><span>作品材料</span><span>展示</span><span>必填</span></div>
            {FIELDS.map(({ key, label }) => (
              <div key={key} className="grid grid-cols-[1fr_4rem_4rem] items-center gap-3 border-t border-neutral-100 px-4 py-3 text-sm">
                <span>{label}</span>
                <input type="checkbox" aria-label={`展示${label}`} checked={config.fields[key].enabled} onChange={(event) => updateField(key, event.target.checked, config.fields[key].required)} />
                <input type="checkbox" aria-label={`${label}必填`} checked={config.fields[key].required} disabled={!config.fields[key].enabled} onChange={(event) => updateField(key, config.fields[key].enabled, event.target.checked)} />
              </div>
            ))}
          </div>
          <AdminField label="作品提交截止（留空则使用活动结束时间）" type="datetime-local" value={deadline} onChange={onDeadlineChange} />
          <MarkdownEditor publicImages onBusyChange={onBusyChange} disabled={saving} label="作品提交要求" value={requirements} onChange={onRequirementsChange} placeholder="说明作品内容、演示方式或附件格式要求" />
        </>
      )}
      <button type="button" onClick={onSave} disabled={saving} className={ADMIN_ACTION_BUTTON_CLASS}><Save className="h-4 w-4" />{saving ? '保存中…' : '保存作品设置'}</button>
    </div>
  );
}
