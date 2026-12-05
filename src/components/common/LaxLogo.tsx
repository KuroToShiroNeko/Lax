interface LaxLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<LaxLogoProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-20 h-20 rounded-[24px]',
};

export function LaxLogo({ size = 'md', className = '' }: LaxLogoProps) {
  return (
    <div
      className={`overflow-hidden border border-white/10 bg-[#09090B] shadow-[0_8px_28px_rgba(0,0,0,0.75)] select-none ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      <img
        src="/lax-logo.png"
        alt="Lax logo"
        draggable={false}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
