interface LaxLogoProps {
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<LaxLogoProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-20 h-20 rounded-[24px]',
};

export function LaxLogo({
  size = 'md',
  interactive = true,
  className = '',
}: LaxLogoProps) {
  return (
    <div
      className={`group relative overflow-hidden border border-white/10 bg-[#09090B] shadow-[0_8px_28px_rgba(0,0,0,0.75)] select-none transition-transform duration-300 ease-out ${
        interactive ? 'hover:scale-105 active:scale-95' : ''
      } ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      <img
        src="/lax-logo.png"
        alt="Lax logo"
        draggable={false}
        className="w-full h-full object-cover"
      />
      {interactive && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 bg-gradient-to-tr from-transparent via-white/15 to-[#A78BFA]/15"
        />
      )}
    </div>
  );
}
