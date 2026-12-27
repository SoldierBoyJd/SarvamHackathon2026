import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-white/15 bg-[var(--room-panel)]/65 px-6 py-10 text-center text-[var(--room-text)] backdrop-blur-md ${className}`}
  >
    {icon && (
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-black/20 text-[var(--room-accent)]">
        {icon}
      </div>
    )}
    <h3 className="font-display text-xl font-medium">{title}</h3>
    {description && (
      <p className="mt-1.5 max-w-md text-sm text-[var(--room-muted)]">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
