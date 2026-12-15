import { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Plus, Save, Trash2 } from 'lucide-react';
import type { RegistrationField, RegistrationFieldType, RegistrationMode } from './types';
import {
  AdminField,
  AdminPanel,
  AdminSelect,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_INPUT_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';

const FIELD_TYPES: Array<{ value: RegistrationFieldType; label: string }> = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'select', label: '单选' },
  { value: 'multiselect', label: '多选' },
  { value: 'number', label: '数字' },
  { value: 'url', label: '链接' },
];

export function normalizeFields(fields: RegistrationField[]): RegistrationField[] {
  return fields.map(field => ({
    ...field, label: field.label.trim(),
    options: field.options?.map(option => option.trim()).filter(Boolean),
  }));
}

export function validateRegistrationFields(fields: RegistrationField[]): string | null {
  if (fields.length > 100) return '报名表最多支持 100 个字段';
  for (const [index, field] of normalizeFields(fields).entries()) {
    const name = `第 ${index + 1} 项「${field.label || '未命名'}」`;
    if (field.type === 'file') return `${name}附件上传已停用，请删除文件字段或改为链接`;
    if (!field.label) return `${name}需要填写字段名称`;
    if (field.label.length > 200) return `${name}字段名称最多 200 个字`;
    if ((field.placeholder?.length ?? 0) > 500) return `${name}占位提示最多 500 个字`;
    if (field.maxLength != null && (!Number.isInteger(field.maxLength) || field.maxLength < 1 || field.maxLength > 10000)) {
      return `${name}最大长度必须是 1 到 10000 的整数`;
    }
    if (field.type !== 'select' && field.type !== 'multiselect') continue;
    const options = field.options ?? [];
    if (!options.length) return `${name}至少需要一个选项`;
    if (options.length > 100 || options.some(option => option.length > 200)) return `${name}最多 100 个选项，每项最多 200 个字`;
    if (new Set(options).size !== options.length) return `${name}含有重复选项，请修改后保存`;
  }
  return null;
}

const DEFAULT_FIELDS: RegistrationField[] = [
  { id: 'name', label: '姓名', type: 'text', required: true, maxLength: 40, placeholder: '怎么称呼你' },
  { id: 'contact', label: '联系方式', type: 'text', required: true, maxLength: 60, placeholder: '手机号或微信，方便组织方联系你' },
  { id: 'note', label: '想参加的原因（可选）', type: 'textarea', required: false, maxLength: 200 },
];

function newField(type: RegistrationFieldType): RegistrationField {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `field-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    label: '',
    type,
    required: false,
    ...(type === 'select' || type === 'multiselect' ? { options: [''] } : {}),
  };
}

export function RegistrationFormBuilder({
  mode,
  fields,
  registrationUrl,
  registrationLabel,
  saving,
  onModeChange,
  onFieldsChange,
  onUrlChange,
  onLabelChange,
  onSave,
}: {
  mode: RegistrationMode;
  fields: RegistrationField[];
  registrationUrl: string;
  registrationLabel: string;
  saving: boolean;
  onModeChange: (mode: RegistrationMode) => void;
  onFieldsChange: (fields: RegistrationField[]) => void;
  onUrlChange: (value: string) => void;
  onLabelChange: (value: string) => void;
  onSave: () => void;
}) {
  const [newType, setNewType] = useState<RegistrationFieldType>('text');
  const [preview, setPreview] = useState(false);
  const error = mode === 'internal' ? validateRegistrationFields(fields) : null;
  const activeFields = fields.length ? normalizeFields(fields) : DEFAULT_FIELDS;

  const updateField = (id: string, patch: Partial<RegistrationField>) => {
    onFieldsChange(fields.map((field) => (field.id === id ? { ...field, ...patch } : field)));
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];
    [next[index], next[target]] = [next[target], next[index]];
    onFieldsChange(next);
  };

  return (
    <div className="space-y-6">
      <AdminPanel title="报名方式">
        <div className="grid sm:grid-cols-2 gap-3">
          {(['internal', 'external'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onModeChange(value)}
              aria-pressed={mode === value}
              className={`rounded-xl p-4 text-left border transition-colors ${
                mode === value
                  ? 'border-brand-500 bg-brand-50/70 text-brand-900'
                  : 'border-neutral-200 bg-neutral-0 text-neutral-900 hover:border-neutral-300 hover:bg-neutral-50/60'
              }`}
            >
              <span className="block text-sm font-semibold">{value === 'internal' ? '站内报名' : '外部链接'}</span>
              <span className={`block mt-1 text-xs ${mode === value ? 'text-brand-900' : 'text-neutral-500'}`}>
                {value === 'internal' ? '使用下方报名表收集资料，提交后直接通过' : '跳转到第三方报名或活动页面'}
              </span>
            </button>
          ))}
        </div>
        {mode === 'external' && (
          <div className="grid sm:grid-cols-2 gap-4 mt-5">
            <AdminField label="外链 URL" value={registrationUrl} onChange={onUrlChange} placeholder="https://..." required />
            <AdminField label="按钮文案" value={registrationLabel} onChange={onLabelChange} placeholder="前往报名" />
          </div>
        )}
      </AdminPanel>

      {mode === 'internal' && (
        <AdminPanel
          title={`报名表字段 (${fields.length})`}
          action={
            <button type="button" onClick={() => setPreview(!preview)} className={ADMIN_OUTLINE_BUTTON_CLASS}>
              <Eye className="w-3.5 h-3.5" /> {preview ? '返回编辑' : '预览表单'}
            </button>
          }
        >
          <p className="mb-4 text-xs text-neutral-600">
            {fields.length ? '自定义报名表' : '默认报名表'} · 共 {activeFields.length} 项 · 必填 {activeFields.filter(f => f.required).length} 项
          </p>
          {error && <p role="alert" className="mb-4 text-sm text-danger-700">{error}</p>}
          {preview ? (
            <RegistrationPreview fields={activeFields} />
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2 mb-5 pb-5 border-b border-neutral-200/80">
                <select aria-label="新字段类型" value={newType} onChange={(event) => setNewType(event.target.value as RegistrationFieldType)} className={ADMIN_INPUT_CLASS}>
                  {FIELD_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
                <button type="button" disabled={fields.length >= 100} onClick={() => onFieldsChange([...fields, newField(newType)])} className={ADMIN_ACTION_BUTTON_CLASS}>
                  <Plus className="w-4 h-4" /> 添加字段
                </button>
              </div>
              <div className="space-y-4">
                {fields.map((field, index) => (
                  <div key={field.id} className="rounded-xl border border-neutral-200/80 bg-neutral-0 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-neutral-500 tabular-nums">
                        {String(index + 1).padStart(2, '0')} · {FIELD_TYPES.find((type) => type.value === field.type)?.label}
                      </span>
                      <div className="flex gap-1">
                        <button type="button" aria-label={`上移 ${field.label || index + 1}`} title="上移" disabled={index === 0} onClick={() => moveField(index, -1)} className="p-2 rounded-lg border border-neutral-200 bg-neutral-0 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 disabled:opacity-30 transition-colors"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <button type="button" aria-label={`下移 ${field.label || index + 1}`} title="下移" disabled={index === fields.length - 1} onClick={() => moveField(index, 1)} className="p-2 rounded-lg border border-neutral-200 bg-neutral-0 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 disabled:opacity-30 transition-colors"><ArrowDown className="w-3.5 h-3.5" /></button>
                        <button type="button" aria-label={`删除 ${field.label || index + 1}`} title="删除字段" onClick={() => { if (window.confirm(`确定删除字段「${field.label || index + 1}」吗？`)) onFieldsChange(fields.filter((item) => item.id !== field.id)); }} className="p-2 rounded-lg border border-neutral-200 bg-neutral-0 text-danger-700 hover:bg-danger-100 hover:border-danger-500/30 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                    <div className="grid md:grid-cols-2 gap-3">
                      <AdminField label="字段名称" value={field.label} onChange={(label) => updateField(field.id, { label })} required />
                      <AdminSelect label="字段类型" value={field.type} options={field.type === 'file' ? [...FIELD_TYPES, { value: 'file', label: '文件（已停用，请改为链接）' }] : FIELD_TYPES} onChange={(type) => updateField(field.id, { type: type as RegistrationFieldType, ...(['select', 'multiselect'].includes(type) ? { options: field.options?.length ? field.options : [''] } : { options: undefined }) })} />
                      {field.type !== 'file' && <AdminField label="占位提示" value={field.placeholder ?? ''} onChange={(placeholder) => updateField(field.id, { placeholder: placeholder || undefined })} />}
                      {['text', 'textarea', 'url'].includes(field.type) && <AdminField label="最大长度" type="number" min={1} value={field.maxLength?.toString() ?? ''} onChange={(value) => updateField(field.id, { maxLength: value ? Number(value) : undefined })} />}
                    </div>
                    {['select', 'multiselect'].includes(field.type) && (
                      <AdminField label="选项（用中文或英文逗号分隔）" placeholder="例如：人工智能，硬件，设计" value={field.options?.join(',') ?? ''} onChange={(value) => updateField(field.id, { options: value.split(/[,，]/) })} required />
                    )}
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                      <input type="checkbox" checked={field.required} onChange={(event) => updateField(field.id, { required: event.target.checked })} className="w-4 h-4 rounded border-neutral-300 accent-brand-700" />
                      必填字段
                    </label>
                  </div>
                ))}
                {fields.length === 0 && <div className="rounded-xl py-10 text-center text-sm text-neutral-500 border border-dashed border-neutral-200 bg-neutral-50/60">添加字段以收集报名资料；不添加将自动使用默认报名表（姓名 / 联系方式 / 参加原因）。</div>}
              </div>
            </>
          )}
          <p className="mt-4 text-xs text-neutral-500">保存后，新报名使用当前字段顺序；历史报名保留提交时的表单快照。</p>
        </AdminPanel>
      )}

      <button type="button" onClick={onSave} disabled={saving || !!error} className={ADMIN_ACTION_BUTTON_CLASS}>
        <Save className="w-4 h-4" /> {saving ? '保存中...' : '保存报名设置'}
      </button>
    </div>
  );
}

function RegistrationPreview({ fields }: { fields: RegistrationField[] }) {
  return (
    <div className="max-w-2xl rounded-xl border border-neutral-200 bg-neutral-50/70 p-5">
      <div className="text-xs font-semibold text-neutral-500 mb-4">报名表单预览</div>
      <div className="space-y-4">
        {fields.map((field) => {
          // 多选预览与学员端一致: 复选卡片(不是原生 multiple select)
          if (field.type === 'multiselect') {
            return (
              <fieldset key={field.id} className="block">
                <legend className="block mb-2 text-xs font-medium text-neutral-700">
                  {field.label || '未命名字段'}{field.required && <span className="text-danger-700"> *</span>}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {field.options?.map((option, index) => (
                    <label key={index} className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-0 px-3 py-2 text-sm text-neutral-700">
                      <input type="checkbox" />{option}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          }
          if (field.type === 'file') return <p key={field.id} className="text-xs text-neutral-600">{field.label}：附件上传已停用，请改为链接字段。</p>;
          return (
            <label key={field.id} className="block text-xs font-medium text-neutral-700">
              <span className="block mb-2">{field.label || '未命名字段'}{field.required && <span className="text-danger-700"> *</span>}</span>
              {field.type === 'textarea' ? (
                <textarea placeholder={field.placeholder} maxLength={field.maxLength} className={ADMIN_INPUT_CLASS} />
              ) : field.type === 'select' ? (
                <select className={ADMIN_INPUT_CLASS} defaultValue="">
                  <option value="" disabled>{field.placeholder || '请选择'}</option>
                  {field.options?.map((option, index) => <option key={index} value={option}>{option}</option>)}
                </select>
              ) : (
                <input type={field.type === 'text' ? 'text' : field.type} placeholder={field.placeholder} maxLength={field.maxLength} className={ADMIN_INPUT_CLASS} />
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
