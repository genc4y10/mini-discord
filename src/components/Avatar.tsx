interface AvatarProps {
  name: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  pixelSize?: number;
  online?: boolean;
  showPresence?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-12 h-12 text-base',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || '?';
}

export function Avatar({
  name,
  color,
  size = 'md',
  pixelSize,
  online = false,
  showPresence = false,
}: AvatarProps) {
  const customStyle = pixelSize
    ? {
        backgroundColor: color,
        width: `${Math.round(pixelSize)}px`,
        height: `${Math.round(pixelSize)}px`,
        fontSize: `${Math.max(10, Math.round(pixelSize * 0.36))}px`,
      }
    : { backgroundColor: color };

  return (
    <div className="relative shrink-0 inline-flex">
      <div
        className={`${pixelSize ? '' : SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-semibold text-white select-none`}
        style={customStyle}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
      {showPresence && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#2D3341] ${
            online ? 'bg-emerald-400' : 'bg-slate-400'
          }`}
          title={online ? 'Çevrimiçi' : 'Çevrimdışı'}
        />
      )}
    </div>
  );
}
