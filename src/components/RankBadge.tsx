import { TIERS } from "../game/progress";

/** Emblema de rank (escudo com asas nas classes altas), um por classe. */
export function RankBadge({ tierIdx, division, size = 64, label = true }: { tierIdx: number; division: number; size?: number; label?: boolean }) {
  const t = TIERS[Math.max(0, Math.min(TIERS.length - 1, tierIdx))] ?? TIERS[0]!;
  const id = `rb-${t.id}`;
  const wings = tierIdx >= 3;
  const emblem = (() => {
    switch (tierIdx) {
      case 0: return <path d="M30 52 L50 40 L70 52 L70 62 L50 50 L30 62 Z" fill={t.light} stroke={t.dark} strokeWidth="2" />;
      case 1: return <><path d="M30 44 L50 33 L70 44 L70 52 L50 41 L30 52 Z" fill={t.light} stroke={t.dark} strokeWidth="2" /><path d="M30 58 L50 47 L70 58 L70 66 L50 55 L30 66 Z" fill={t.light} stroke={t.dark} strokeWidth="2" /></>;
      case 2: return <path d="M50 30 L57 47 L75 48 L61 59 L66 76 L50 66 L34 76 L39 59 L25 48 L43 47 Z" fill={t.light} stroke={t.dark} strokeWidth="2.5" />;
      case 3: return <><path d="M50 28 L72 52 L50 80 L28 52 Z" fill={t.light} stroke={t.dark} strokeWidth="2.5" /><path d="M28 52 L72 52 M50 28 L40 52 L50 80 L60 52 Z" fill="none" stroke={t.dark} strokeWidth="1.5" opacity="0.7" /></>;
      case 4: return <><path d="M38 32 L62 32 L76 52 L50 80 L24 52 Z" fill={t.light} stroke={t.dark} strokeWidth="2.5" /><path d="M24 52 L76 52 M38 32 L44 52 L50 80 L56 52 L62 32" fill="none" stroke={t.dark} strokeWidth="1.5" opacity="0.7" /></>;
      case 5: return <><path d="M50 26 L70 38 L70 62 L50 78 L30 62 L30 38 Z" fill={t.light} stroke={t.dark} strokeWidth="2.5" /><path d="M50 26 L50 78 M30 38 L70 62 M70 38 L30 62" stroke={t.dark} strokeWidth="1.4" opacity="0.6" /><circle cx="50" cy="52" r="6" fill="#fff" opacity="0.85" /></>;
      default: return <><path d="M50 22 L56 42 L76 36 L64 52 L78 66 L58 62 L50 84 L42 62 L22 66 L36 52 L24 36 L44 42 Z" fill={t.light} stroke={t.dark} strokeWidth="2.5" /><circle cx="50" cy="52" r="7" fill="#fff" /></>;
    }
  })();
  return (
    <svg className="rank-badge" width={size} height={size * 1.1} viewBox="0 0 100 110" role="img" aria-label={`${t.name} ${division}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.light} /><stop offset="0.5" stopColor={t.main} /><stop offset="1" stopColor={t.dark} /></linearGradient>
        <radialGradient id={`${id}-glow`}><stop offset="0" stopColor={t.glow} stopOpacity="0.9" /><stop offset="1" stopColor={t.glow} stopOpacity="0" /></radialGradient>
      </defs>
      {tierIdx >= 4 && <circle cx="50" cy="55" r="52" fill={`url(#${id}-glow)`} />}
      {wings && <>
        <path d="M14 40 Q-6 34 -2 12 Q14 20 22 30 Q8 30 14 40 Z M12 52 Q-10 52 -8 30 Q10 38 20 46 Z M16 64 Q-4 70 -6 50 Q10 54 20 58 Z" fill={`url(#${id})`} stroke={t.dark} strokeWidth="1.5" transform="translate(3 2)" />
        <path d="M86 40 Q106 34 102 12 Q86 20 78 30 Q92 30 86 40 Z M88 52 Q110 52 108 30 Q90 38 80 46 Z M84 64 Q104 70 106 50 Q90 54 80 58 Z" fill={`url(#${id})`} stroke={t.dark} strokeWidth="1.5" transform="translate(-3 2)" />
      </>}
      <path d="M50 4 L90 19 L90 60 Q90 88 50 106 Q10 88 10 60 L10 19 Z" fill={`url(#${id})`} stroke={t.dark} strokeWidth="4" strokeLinejoin="round" />
      <path d="M50 12 L82 24 L82 59 Q82 81 50 96 Q18 81 18 59 L18 24 Z" fill="#0d1020" opacity="0.55" />
      <path d="M50 12 L82 24 L82 59 Q82 81 50 96 Q18 81 18 59 L18 24 Z" fill="none" stroke={t.light} strokeWidth="1.5" opacity="0.8" />
      {emblem}
      <path d="M20 22 L50 10 L58 13 L24 30 Z" fill="#fff" opacity="0.25" />
      {label && <><rect x="36" y="86" width="28" height="18" rx="5" fill={t.dark} stroke={t.light} strokeWidth="1.5" /><text x="50" y="100" textAnchor="middle" fontSize="14" fontWeight="900" fill="#fff" fontFamily="sans-serif">{division}</text></>}
    </svg>
  );
}
