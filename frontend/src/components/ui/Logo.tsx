/** Wordmark: an ink tile with a pin whose centre is a radius ring (the product in one glyph). */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--ink)" />
      <path d="M16 6.5c-4.4 0-7.8 3.3-7.8 7.6 0 5.5 7.8 12.4 7.8 12.4s7.8-6.9 7.8-12.4c0-4.3-3.4-7.6-7.8-7.6z" fill="var(--bg)" />
      <circle cx="16" cy="14.2" r="3.6" fill="none" stroke="var(--color-accent)" strokeWidth="1.8" />
      <circle cx="16" cy="14.2" r="1.3" fill="var(--color-accent)" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark />
      {compact ? null : (
        <span className="text-[15px] font-semibold tracking-[-0.02em]">
          nearby<span className="text-[var(--color-accent)]">.</span>
        </span>
      )}
    </span>
  );
}
