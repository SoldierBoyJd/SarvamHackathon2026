import React from 'react';

interface AvatarProps {
  name: string;
  initials: string;
  src?: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showStatus?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  initials,
  src,
  accentColor = '#a25a2b',
  size = 'md',
  isOnline = false,
  showStatus = false,
  className = '',
}) => {
  const [imgError, setImgError] = React.useState(false);

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      {src && !imgError ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover ring-1 ring-[var(--border-hairline)]`}
        />
      ) : (
        <div
          aria-label={name}
          style={{
            backgroundColor: `color-mix(in srgb, ${accentColor} 20%, var(--room-paper))`,
            color: 'var(--room-ink)',
            borderColor: 'var(--room-paper)',
          }}
          className={`${SIZE_CLASSES[size]} flex items-center justify-center rounded-full border font-semibold tracking-tight select-none`}
        >
          {initials}
        </div>
      )}
      {showStatus && (
        <span
          title={isOnline ? `${name} is online` : `${name} is away`}
          aria-label={isOnline ? 'Online' : 'Away'}
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] ${
            isOnline ? 'bg-[var(--accent-sage)]' : 'bg-[var(--ink-muted)]/40'
          }`}
        />
      )}
    </div>
  );
};

