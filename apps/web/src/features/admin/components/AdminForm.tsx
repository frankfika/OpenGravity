import { DocumentTextArea } from '../../../components/DocumentTextArea';
/**
 * AdminForm — 公共管理后台表单与页头组件（统一温暖轻编辑体风格）
 */
import { useId, type ReactNode } from 'react';
import { cn } from '../../../lib/cn';

export type AdminButtonVariant = 'primary' | 'secondary' | 'danger';
export type AdminButtonSize = 'sm' | 'md';

export const ADMIN_INPUT_CLASS =
  'w-full rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-500 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export const ADMIN_CARD_CLASS =
  'rounded-2xl border border-neutral-200/80 bg-neutral-0 shadow-sm';

/**
 * 按钮配色变体(唯一事实源)
 *
 * AdminButton 的 variant 与紧凑版 ADMIN_*_BUTTON_CLASS 共用同一份配色,
 * 避免同一个按钮在两处各写一遍配色导致漂移。
 */
const ADMIN_BUTTON_VARIANT_CLASS = {
  primary: 'bg-brand-700 text-ink-fg dark:text-neutral-950 hover:bg-brand-900',
  secondary:
    'border border-neutral-200 bg-neutral-0 text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 hover:border-neutral-300',
  danger:
    'border border-danger-500/30 bg-danger-100 text-danger-700 hover:bg-danger-500 hover:text-ink-fg',
} as const;

/**
 * 紧凑按钮底座(px-4 py-2 text-xs)
 *
 * 与 AdminButton 的 md 尺寸(px-5 py-2.5 text-xs sm:text-sm)刻意不同 ——
 * 后台黑客松面板一直是紧凑规格,不要混用。
 */
const ADMIN_COMPACT_BUTTON_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export const ADMIN_ACTION_BUTTON_CLASS = `${ADMIN_COMPACT_BUTTON_BASE} ${ADMIN_BUTTON_VARIANT_CLASS.primary}`;
export const ADMIN_OUTLINE_BUTTON_CLASS = `${ADMIN_COMPACT_BUTTON_BASE} ${ADMIN_BUTTON_VARIANT_CLASS.secondary}`;
export const ADMIN_DANGER_BUTTON_CLASS = `${ADMIN_COMPACT_BUTTON_BASE} ${ADMIN_BUTTON_VARIANT_CLASS.danger}`;

// =============================================================
// AdminPageHeader — 统一后台页头（对齐 AdminLayout / AdminDegreesPage）
// =============================================================
export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-end justify-between flex-wrap gap-4 mb-6', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-xs font-semibold text-brand-900 mb-1">{eyebrow}</div>
        )}
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-xs sm:text-sm text-neutral-500 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

// =============================================================
// AdminField — text / number input + textarea
// =============================================================
export function AdminField({
  label,
  value,
  onChange,
  type = 'text',
  required,
  multiline,
  disabled,
  placeholder,
  rows,
  min,
  max,
  step,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  multiline?: boolean;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
  min?: number;
  max?: number;
  step?: number;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger-700">
            *
          </span>
        )}
      </label>
      {multiline ? (
        <DocumentTextArea
          id={id}
          value={value}
          onValue={onChange}
          rows={rows ?? 3}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          className={cn(ADMIN_INPUT_CLASS, 'resize-y')}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          min={min}
          max={max}
          step={step}
          className={ADMIN_INPUT_CLASS}
        />
      )}
    </div>
  );
}

// =============================================================
// AdminSelect — select 下拉
// =============================================================
export function AdminSelect({
  label,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger-700">
            *
          </span>
        )}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className={ADMIN_INPUT_CLASS}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// =============================================================
// AdminButton — primary / secondary / danger
// =============================================================
export function AdminButton({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  disabled,
  type = 'button',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const sizeCls = size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-5 py-2.5 text-xs sm:text-sm';
  const variantCls = ADMIN_BUTTON_VARIANT_CLASS[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(base, sizeCls, variantCls, className)}
    >
      {children}
    </button>
  );
}

// =============================================================
// AdminLabel — 小标题(用于表单内分组)
//
// P2-3: 之前这个组件渲染的是「没有 htmlFor 的裸 <label>」—— 它跟任何控件都没有
// 关联, 屏幕阅读器读不出它, axe 也判不出 label 指向谁。
// 现在:
//   - 传 htmlFor → 渲染真正的 <label for=...>, 与目标原生控件建立关联;
//     对应的控件必须补上同一个 id。
//   - 不传 htmlFor → 渲染 <span>(分组标题语义), 并用 useId() 生成 id,
//     需要被 aria-labelledby 引用的分组容器可以传 id 显式指定。
// =============================================================
export function AdminLabel({
  children,
  htmlFor,
  id,
}: {
  children: ReactNode;
  /** 目标控件的 id —— 传了就渲染 <label for> */
  htmlFor?: string;
  /** label 自身的 id(分组容器用 aria-labelledby 引用时需要) */
  id?: string;
}) {
  const generatedId = useId();
  const labelId = id ?? generatedId;
  const className = 'text-xs font-medium text-neutral-700 mb-1.5 block';
  if (htmlFor) {
    return (
      <label htmlFor={htmlFor} id={labelId} className={className}>
        {children}
      </label>
    );
  }
  return (
    <span id={labelId} className={className}>
      {children}
    </span>
  );
}

// =============================================================
// AdminPanel — 后台内容面板(标题 + 右上角操作 + 内容)
// =============================================================
export function AdminPanel({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={cn(ADMIN_CARD_CLASS, 'p-5 md:p-6')}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-sm sm:text-base font-semibold tracking-tight text-neutral-900">
          {title}
        </h3>
        {action}
      </div>
      {subtitle && (
        <p className="-mt-3 mb-4 text-xs text-neutral-500">{subtitle}</p>
      )}
      {children}
    </section>
  );
}
