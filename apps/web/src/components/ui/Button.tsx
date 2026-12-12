/**
 * Button — 基础组件
 *
 * variant: primary(紫色主 CTA) / secondary(中性描边) / ghost(纯文字) / danger
 * size: sm / md / lg
 * 支持 leftIcon / rightIcon / isLoading / disabled
 *
 * 设计系统约定(见 DESIGN.md §9):
 *   - 主 CTA 是唯一的强调色落点:bg-brand-700,hover 收到 brand-900
 *   - 胶囊形主按钮
 *   - 焦点环 2px brand-500 + 2px offset,永远可见
 *   - 禁用态不是「变淡」,而是换成中性档(bg-neutral-100 / text-neutral-400)
 *   - 移动端触摸目标 ≥ 44px(max-sm:min-h-11)
 */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  isLoading?: boolean;
  fullWidth?: boolean;
}

const baseClass =
  'inline-flex items-center justify-center gap-2 font-medium rounded-full ' +
  'transition-colors duration-150 select-none whitespace-nowrap ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-neutral-0 dark:focus-visible:ring-offset-neutral-950 ' +
  'disabled:cursor-not-allowed disabled:pointer-events-none';

const variantClass: Record<ButtonVariant, string> = {
  // 主 CTA:全站唯一强调色落点
  primary:
    // 暗色 brand-700/900 翻成浅紫,文字随主题翻深
    'bg-brand-700 text-ink-fg dark:text-neutral-950 hover:bg-brand-900 active:bg-brand-700 shadow-sm font-semibold ' +
    'disabled:bg-neutral-100 disabled:text-neutral-400 disabled:shadow-none',
  // 次 CTA:中性描边,不抢主行动
  secondary:
    'bg-neutral-0 text-neutral-900 border border-neutral-200 hover:bg-neutral-50 hover:border-neutral-300 ' +
    'dark:bg-neutral-0 dark:text-neutral-900 ' +
    'disabled:bg-neutral-100 disabled:text-neutral-400 disabled:border-neutral-200',
  // 三级:纯文字,强调色只给链接级操作
  ghost:
    'bg-transparent text-brand-700 hover:bg-neutral-100 hover:text-brand-900 ' +
    'disabled:text-neutral-400 disabled:hover:bg-transparent',
  // 危险操作:实心红,hover 收到深一档
  danger:
    'bg-danger-500 text-white hover:bg-danger-700 active:bg-danger-500 ' +
    'disabled:bg-neutral-100 disabled:text-neutral-400',
};

const sizeClass: Record<ButtonSize, string> = {
  sm: 'h-8 max-sm:min-h-11 px-3 text-body-sm',
  md: 'h-10 max-sm:min-h-11 px-4 text-body-sm',
  lg: 'h-12 max-sm:min-h-11 px-6 text-body',
};

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'className'> = {}) {
  return cn(
    baseClass,
    variantClass[variant],
    sizeClass[size],
    fullWidth && 'w-full',
    className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    leftIcon,
    rightIcon,
    isLoading = false,
    fullWidth = false,
    disabled,
    className,
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={buttonClassName({ variant, size, fullWidth, className })}
      {...rest}
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!isLoading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
    </button>
  );
});
