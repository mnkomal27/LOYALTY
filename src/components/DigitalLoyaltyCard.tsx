import { useState } from 'react';
import {
  Check,
  Coffee,
  Crown,
  Gem,
  RotateCw,
  Scissors,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { QrCodeDisplay } from './QrCodeDisplay';
import { AnimatedNumber } from './ui/MotionPrimitives';
import { haptics } from '../lib/haptics';

interface DigitalLoyaltyCardProps {
  businessName: string;
  businessCategory?: string;
  businessLogo?: string | null;
  customerName: string;
  customerCode: string;
  programName: string;
  rewardTitle: string;
  currentStamps: number;
  stampsRequired: number;
  rewardsAvailable?: number;
  stampIcon?: string;
  cardTheme?: string;
  qrToken?: string;
  onRotateQr?: () => void;
  allowFlip?: boolean;
  highlightLastStamp?: boolean;
  compact?: boolean;
}

const THEME_STYLES: Record<string, { bg: string; edge: string; accent: string; sub: string; track: string; fill: string; stampFilled: string }> = {
  emerald: {
    bg: 'from-[#065F46] via-[#064E3B] to-[#022C22]',
    edge: 'border-emerald-300/35',
    accent: 'text-emerald-50',
    sub: 'text-emerald-200/80',
    track: 'bg-emerald-950/60',
    fill: 'bg-gradient-to-r from-emerald-300 to-amber-200',
    stampFilled: 'border-amber-200/90 bg-gradient-to-br from-amber-200 to-emerald-200 text-emerald-950 shadow-[0_8px_20px_-8px_rgba(252,211,77,0.7)]',
  },
  sapphire: {
    bg: 'from-[#1E3A8A] via-[#172554] to-[#0B132B]',
    edge: 'border-sky-300/35',
    accent: 'text-sky-50',
    sub: 'text-sky-200/80',
    track: 'bg-slate-950/55',
    fill: 'bg-gradient-to-r from-sky-300 to-cyan-200',
    stampFilled: 'border-sky-100/90 bg-gradient-to-br from-white to-sky-200 text-blue-950 shadow-[0_8px_20px_-8px_rgba(125,211,252,0.7)]',
  },
  rosegold: {
    bg: 'from-[#9F5C5B] via-[#6D3A3E] to-[#341A21]',
    edge: 'border-rose-200/40',
    accent: 'text-rose-50',
    sub: 'text-rose-100/80',
    track: 'bg-black/30',
    fill: 'bg-gradient-to-r from-rose-100 to-amber-100',
    stampFilled: 'border-amber-100/90 bg-gradient-to-br from-amber-50 to-rose-200 text-rose-950 shadow-[0_8px_20px_-8px_rgba(254,205,211,0.7)]',
  },
  amber: {
    bg: 'from-[#78350F] via-[#451A03] to-[#1C0D02]',
    edge: 'border-amber-300/35',
    accent: 'text-amber-50',
    sub: 'text-amber-200/80',
    track: 'bg-black/40',
    fill: 'bg-gradient-to-r from-amber-300 to-yellow-100',
    stampFilled: 'border-yellow-100/90 bg-gradient-to-br from-yellow-100 to-amber-300 text-amber-950 shadow-[0_8px_20px_-8px_rgba(251,191,36,0.7)]',
  },
  obsidian: {
    bg: 'from-[#182133] via-[#0E1525] to-[#070B14]',
    edge: 'border-sky-200/20',
    accent: 'text-white',
    sub: 'text-slate-300/75',
    track: 'bg-white/10',
    fill: 'bg-gradient-to-r from-emerald-400 to-sky-400',
    stampFilled: 'border-white/85 bg-white text-slate-950 shadow-[0_6px_18px_-8px_rgba(255,255,255,0.65)]',
  },
  graphite: {
    bg: 'from-[#2A3342] via-[#1B2230] to-[#101622]',
    edge: 'border-slate-300/25',
    accent: 'text-slate-50',
    sub: 'text-slate-300/80',
    track: 'bg-white/15',
    fill: 'bg-gradient-to-r from-sky-300 to-emerald-300',
    stampFilled: 'border-white/85 bg-white text-slate-950 shadow-[0_6px_18px_-8px_rgba(255,255,255,0.65)]',
  },
  silver: {
    bg: 'from-[#E2E8F0] via-[#CBD5E1] to-[#94A3B8]',
    edge: 'border-white/80',
    accent: 'text-slate-950',
    sub: 'text-slate-700',
    track: 'bg-slate-900/15',
    fill: 'bg-slate-900',
    stampFilled: 'border-slate-900 bg-slate-900 text-white shadow-sm',
  },
  charcoal: {
    bg: 'from-[#1F2430] via-[#141923] to-[#0B0E14]',
    edge: 'border-white/15',
    accent: 'text-white',
    sub: 'text-slate-400',
    track: 'bg-white/10',
    fill: 'bg-gradient-to-r from-emerald-300 to-cyan-300',
    stampFilled: 'border-white/85 bg-white text-slate-950 shadow-[0_6px_18px_-8px_rgba(255,255,255,0.65)]',
  },
  slate: {
    bg: 'from-[#1E293B] via-[#131C2B] to-[#0A101B]',
    edge: 'border-cyan-200/20',
    accent: 'text-slate-100',
    sub: 'text-slate-300/80',
    track: 'bg-white/10',
    fill: 'bg-gradient-to-r from-cyan-300 to-blue-400',
    stampFilled: 'border-cyan-100 bg-cyan-50 text-slate-950 shadow-[0_6px_18px_-8px_rgba(103,232,249,0.55)]',
  },
};

function StampGlyph({ icon, className }: { icon: string; className?: string }) {
  switch (icon) {
    case 'coffee':
      return <Coffee className={className} strokeWidth={1.75} />;
    case 'crown':
      return <Crown className={className} strokeWidth={1.75} />;
    case 'scissors':
      return <Scissors className={className} strokeWidth={1.75} />;
    case 'bag':
      return <ShoppingBag className={className} strokeWidth={1.75} />;
    case 'gem':
      return <Gem className={className} strokeWidth={1.75} />;
    case 'check':
      return <Check className={className} strokeWidth={2} />;
    default:
      return <Star className={className} strokeWidth={1.75} />;
  }
}

export function DigitalLoyaltyCard({
  businessName,
  businessCategory,
  businessLogo,
  customerName,
  customerCode,
  programName,
  rewardTitle,
  currentStamps,
  stampsRequired,
  rewardsAvailable = 0,
  stampIcon = 'star',
  cardTheme = 'obsidian',
  qrToken,
  onRotateQr,
  allowFlip = true,
  highlightLastStamp = false,
  compact = false,
}: DigitalLoyaltyCardProps) {
  const [flipped, setFlipped] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const isSilver = cardTheme === 'silver';
  const theme = THEME_STYLES[cardTheme] ?? THEME_STYLES.obsidian;

  const remaining = Math.max(0, stampsRequired - currentStamps);
  const progressPct = Math.min(100, Math.round((currentStamps / Math.max(1, stampsRequired)) * 100));
  const slots = Array.from({ length: Math.min(stampsRequired, 15) }, (_, i) => i < currentStamps);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: -(py - 0.5) * 7,
      ry: (px - 0.5) * 9,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const resetTilt = () => setTilt((t) => ({ ...t, rx: 0, ry: 0, active: false }));

  return (
    <div
      className="w-full select-none"
      style={{ perspective: '1200px' }}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
    >
      <div
        className="relative w-full transition-transform duration-500"
        style={{
          transformStyle: 'preserve-3d',
          transitionTimingFunction: 'cubic-bezier(0.22, 1.12, 0.36, 1)',
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry + (flipped ? 180 : 0)}deg)`,
        }}
      >
        {/* Front Face */}
        <div
          className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br ${theme.bg} ${theme.edge} ${
            compact ? 'p-5' : 'p-6 sm:p-7'
          } shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]`}
          style={{ backfaceVisibility: 'hidden' }}
        >
          {/* Mouse-follow metallic reflection glare */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 1 : 0.35,
              background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, ${
                isSilver ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.1)'
              }, transparent 55%)`,
            }}
          />

          {rewardsAvailable > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent animate-reward-shimmer"
            />
          )}

          {/* Header */}
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {businessLogo ? (
                <img
                  src={businessLogo}
                  alt={businessName}
                  className="h-10 w-10 rounded-lg border border-white/15 object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border font-display text-sm font-bold shrink-0 ${
                    isSilver
                      ? 'border-zinc-900/20 bg-zinc-900 text-white'
                      : 'border-white/20 bg-white/10 text-white'
                  }`}
                >
                  {businessName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className={`truncate font-display text-base font-semibold ${theme.accent}`}>
                  {businessName}
                </p>
                <p className={`truncate text-xs ${theme.sub}`}>
                  {programName}
                  {businessCategory ? ` · ${businessCategory}` : ''}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className={`font-mono text-xs tabular-nums ${theme.accent}`}>
                <AnimatedNumber value={currentStamps} />/{stampsRequired}
              </p>
              <p className={`text-[11px] ${theme.sub}`}>stamps</p>
            </div>
          </div>

          {/* Stamp Grid */}
          <div
            className={`relative mt-6 grid gap-2.5 ${
              slots.length <= 6
                ? 'grid-cols-6'
                : slots.length <= 10
                  ? 'grid-cols-5'
                  : 'grid-cols-6'
            }`}
          >
            {slots.map((filled, idx) => (
              <div
                key={idx}
                className={`flex aspect-square items-center justify-center rounded-xl border transition-all duration-300 ${
                  filled
                    ? theme.stampFilled
                    : isSilver
                      ? 'border-slate-900/20 bg-slate-900/5 text-slate-600'
                      : 'border-white/16 bg-white/[0.05] text-white/45'
                } ${highlightLastStamp && idx === currentStamps - 1 ? 'animate-stamp-in' : ''}`}
              >
                {filled ? (
                  <StampGlyph icon={stampIcon} className="h-4 w-4" />
                ) : (
                  <span className="font-mono text-[11px] tabular-nums">{idx + 1}</span>
                )}
              </div>
            ))}
          </div>

          {/* Smooth Animated Progress Bar */}
          <div className={`relative mt-5 h-1.5 w-full overflow-hidden rounded-full ${theme.track}`}>
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${theme.fill}`}
              style={{ width: `${rewardsAvailable > 0 ? 100 : progressPct}%` }}
            />
          </div>

          {/* Reward status */}
          <div
            className={`relative mt-5 flex items-center justify-between gap-4 border-t pt-4 ${
              isSilver ? 'border-zinc-900/15' : 'border-white/10'
            }`}
          >
            <div className="min-w-0">
              <p className={`truncate text-xs font-semibold ${theme.accent}`}>
                {rewardsAvailable > 0
                  ? `${rewardsAvailable} reward ready · ${rewardTitle}`
                  : rewardTitle}
              </p>
              <p className={`mt-0.5 text-[11px] ${theme.sub}`}>
                {rewardsAvailable > 0
                  ? 'Present QR code to staff to redeem'
                  : `${remaining} more stamp${remaining === 1 ? '' : 's'} to unlock`}
              </p>
            </div>
            {allowFlip && qrToken && (
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setFlipped(true);
                }}
                className={`btn-press rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isSilver
                    ? 'border-zinc-900/25 bg-zinc-900 text-white hover:bg-zinc-800'
                    : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                Show QR
              </button>
            )}
          </div>

          {/* Footer holder */}
          <div className={`relative mt-4 flex items-center justify-between text-[11px] ${theme.sub}`}>
            <span className="truncate font-medium">{customerName}</span>
            <span className="font-mono tabular-nums">{customerCode}</span>
          </div>
        </div>

        {/* Back Face — Secure Customer QR */}
        {allowFlip && qrToken && (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-between rounded-2xl border bg-gradient-to-br ${theme.bg} ${theme.edge} p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]`}
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          >
            <div className="flex w-full items-center justify-between">
              <p className={`font-display text-sm font-semibold ${theme.accent}`}>
                {businessName}
              </p>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setFlipped(false);
                }}
                className={`btn-press rounded-lg border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isSilver
                    ? 'border-zinc-900/20 text-zinc-900 hover:bg-zinc-900/10'
                    : 'border-white/15 text-zinc-200 hover:bg-white/10'
                }`}
              >
                Card Front
              </button>
            </div>

            <QrCodeDisplay value={qrToken} size={148} lightSurface={true} />

            <div className="flex w-full items-center justify-between text-[11px]">
              <span className={`font-mono ${theme.sub}`}>Revocable card token</span>
              {onRotateQr && (
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    onRotateQr();
                  }}
                  className={`inline-flex items-center gap-1 font-medium transition-opacity hover:opacity-80 cursor-pointer ${theme.accent}`}
                >
                  <RotateCw className="h-3 w-3" strokeWidth={1.75} />
                  Refresh QR
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
