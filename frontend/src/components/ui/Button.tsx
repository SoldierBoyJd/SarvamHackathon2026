import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'sage' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-terracotta)] text-[var(--ink-on-accent)] hover:bg-[var(--accent-terracotta-hover)] border border-transparent',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-medium)] hover:bg-[var(--bg-surface-warm)]',
  ghost:
    'bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-warm)] hover:text-[var(--ink-primary)] border border-transparent',
  sage: 'bg-[var(--accent-sage)] text-[var(--ink-on-accent)] hover:opacity-92 border border-transparent',
  danger:
    'bg-[var(--accent-crimson-soft)] text-[var(--accent-crimson)] border border-[var(--accent-crimson)]/25 hover:bg-[var(--accent-crimson)] hover:text-white',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-sm gap-1.5 rounded-full',
  md: 'min-h-11 px-4 text-sm font-medium gap-2 rounded-full',
  lg: 'min-h-12 px-5 text-base font-medium gap-2.5 rounded-full',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  type = 'button',
  ...props
}) => {
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      {children}
    </button>
  );
};

