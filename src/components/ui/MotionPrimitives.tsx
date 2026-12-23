import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, RotateCcw, X } from 'lucide-react';
import { haptics } from '../../lib/haptics';

/* -------------------------------------------------------------------------- */
/* 1. Steady Animated Numbers                                                 */
/* -------------------------------------------------------------------------- */

interface AnimatedNumberProps {
  value: number;
  duration?: number;
  format?: (val: number) => string;
  className?: string;
}

export function AnimatedNumber({
  value,
  duration = 480,
  format = (v) => Math.round(v).toLocaleString('en-IN'),
  className = '',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = value;
    prevRef.current = value;

    if (startVal === endVal) {
      setDisplay(endVal);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(endVal);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // Cubic ease-out for calm, steady settling
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (endVal - startVal) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(endVal);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return <span className={`tabular-nums ${className}`}>{format(display)}</span>;
}

/* -------------------------------------------------------------------------- */
/* 2. Skeleton Loaders                                                        */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-lg bg-[#16171B] ${className}`}
    />
  );
}

export function KpiSkeletonGrid({ count = 4, cols = 'md:grid-cols-4' }: { count?: number; cols?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-4 ${cols}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="rounded-xl border border-white/8 bg-[#0F1012] p-5 space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-20" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/8 bg-[#0F1012] p-5 space-y-3.5">
      <div className="flex gap-4 border-b border-white/8 pb-3">
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton key={idx} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 py-1.5">
          {Array.from({ length: columns }).map((__, cIdx) => (
            <Skeleton key={cIdx} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0F1012] p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <Skeleton className="h-5 w-12" />
      </div>
      <div className="grid grid-cols-5 gap-2.5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <Skeleton key={idx} className="aspect-square rounded-xl" />
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-white/8 pt-4">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-7 w-20 rounded-lg" />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Spring Sheet / Modal / Drawer                                           */
/* -------------------------------------------------------------------------- */

interface SpringSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  variant?: 'modal' | 'bottom' | 'side';
  maxWidth?: string;
  children: React.ReactNode;
}

export function SpringSheet({
  open,
  onClose,
  title,
  subtitle,
  variant = 'modal',
  maxWidth = 'max-w-lg',
  children,
}: SpringSheetProps) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(id);
    } else {
      setVisible(false);
      const timer = window.setTimeout(() => setMounted(false), 280);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const wrapperAlign =
    variant === 'side'
      ? 'justify-end items-stretch'
      : variant === 'bottom'
        ? 'items-end justify-center sm:items-center'
        : 'items-center justify-center p-4';

  const panelClasses =
    variant === 'side'
      ? `h-full w-full ${maxWidth} border-l border-white/12 rounded-none sm:rounded-l-2xl`
      : variant === 'bottom'
        ? `w-full ${maxWidth} rounded-t-2xl sm:rounded-2xl border border-white/15`
        : `w-full ${maxWidth} rounded-2xl border border-white/15`;

  const transformClosed =
    variant === 'side'
      ? 'translate-x-8 opacity-0'
      : variant === 'bottom'
        ? 'translate-y-10 opacity-0 sm:scale-95'
        : 'scale-95 translate-y-3 opacity-0';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 z-50 flex ${wrapperAlign}`}
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/75 transition-opacity duration-250 ease-out ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        className={`relative z-10 max-h-[92vh] overflow-y-auto bg-[#101114] p-6 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)] transition-all duration-300 ${panelClasses} ${
          visible ? 'translate-x-0 translate-y-0 scale-100 opacity-100' : transformClosed
        }`}
        style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1.15, 0.36, 1)' }}
      >
        {(title || subtitle) && (
          <div className="mb-5 flex items-start justify-between gap-4">
            <div className="min-w-0">
              {title && <h3 className="font-display text-lg font-bold text-white truncate">{title}</h3>}
              {subtitle && <p className="mt-0.5 text-xs text-zinc-400">{subtitle}</p>}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => {
                haptics.tap();
                onClose();
              }}
              className="btn-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Undo Toast Banner                                                       */
/* -------------------------------------------------------------------------- */

export interface ToastNotice {
  id: number;
  type: 'ok' | 'err';
  text: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export function ToastHost({
  notice,
  onDismiss,
}: {
  notice: ToastNotice | null;
  onDismiss: () => void;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!notice) {
      setVisible(false);
      return;
    }
    const raf = requestAnimationFrame(() => setVisible(true));
    const timer = window.setTimeout(
      () => {
        setVisible(false);
        window.setTimeout(onDismiss, 220);
      },
      notice.onUndo ? 6000 : 3800,
    );
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [notice, onDismiss]);

  if (!notice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 left-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 transition-all duration-300 ${
        visible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-4 opacity-0 scale-95'
      }`}
      style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1.12, 0.36, 1)' }}
    >
      <div
        className={`relative overflow-hidden rounded-xl border px-4 py-3 shadow-2xl ${
          notice.type === 'err'
            ? 'border-red-900/70 bg-[#1B1112] text-red-100'
            : 'border-white/20 bg-[#141519] text-zinc-100'
        }`}
      >
        <div className="flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {notice.type === 'err' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" strokeWidth={1.75} />
            ) : (
              <Check className="h-4 w-4 shrink-0 text-zinc-200" strokeWidth={1.75} />
            )}
            <span className="truncate font-medium">{notice.text}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notice.onUndo && (
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  const fn = notice.onUndo;
                  onDismiss();
                  fn?.();
                }}
                className="btn-press inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                {notice.undoLabel || 'Undo'}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={onDismiss}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
        {notice.onUndo && (
          <div
            aria-hidden="true"
            className="toast-drain absolute inset-x-0 bottom-0 h-[2px] bg-white/40 origin-left"
          />
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Inline Helpful Validation Error                                         */
/* -------------------------------------------------------------------------- */

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-red-300 animate-fade-up">
      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-red-400" strokeWidth={1.75} />
      <span>{message}</span>
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Refined Monochrome Empty State                                          */
/* -------------------------------------------------------------------------- */

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  illustration?: 'cards' | 'table' | 'inbox';
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  illustration = 'cards',
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#0D0E10] px-6 py-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#141519]">
        {illustration === 'cards' && (
          <svg viewBox="0 0 48 48" className="h-9 w-9 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="6" y="14" width="30" height="20" rx="3" strokeOpacity="0.4" transform="rotate(-6 21 24)" />
            <rect x="11" y="15" width="30" height="20" rx="3" fill="#0F1012" />
            <circle cx="19" cy="24" r="2.2" />
            <circle cx="26" cy="24" r="2.2" strokeOpacity="0.45" />
            <circle cx="33" cy="24" r="2.2" strokeOpacity="0.45" />
          </svg>
        )}
        {illustration === 'table' && (
          <svg viewBox="0 0 48 48" className="h-9 w-9 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="8" y="10" width="32" height="28" rx="3" />
            <line x1="8" y1="18" x2="40" y2="18" />
            <line x1="14" y1="25" x2="28" y2="25" strokeOpacity="0.6" />
            <line x1="14" y1="31" x2="34" y2="31" strokeOpacity="0.35" />
          </svg>
        )}
        {illustration === 'inbox' && (
          <svg viewBox="0 0 48 48" className="h-9 w-9 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M9 28l5-15h20l5 15v8a2 2 0 01-2 2H11a2 2 0 01-2-2v-8z" />
            <path d="M9 28h10l2 4h6l2-4h10" strokeOpacity="0.65" />
          </svg>
        )}
      </div>
      <p className="font-display text-sm font-semibold text-white">{title}</p>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={() => {
            haptics.tap();
            onAction();
          }}
          className="btn-press mt-5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Monochrome Metallic Celebration Overlay (Stamp / Reward Unlocked)       */
/* -------------------------------------------------------------------------- */

export function SuccessCelebration({
  title,
  subtitle,
  onDone,
}: {
  title: string;
  subtitle?: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 1850);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div
      onClick={onDone}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-6 animate-fade-in"
    >
      <div
        className="relative flex flex-col items-center overflow-hidden rounded-2xl border border-white/25 bg-[#111215] px-10 py-8 text-center shadow-[0_32px_90px_rgba(0,0,0,0.9)] animate-spring-pop"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent animate-reward-shimmer"
        />
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/60 bg-white text-zinc-950 shadow-lg">
          <Check className="h-7 w-7" strokeWidth={2.2} />
        </div>
        <h3 className="mt-4 font-display text-lg font-bold text-white">{title}</h3>
        {subtitle && <p className="mt-1 max-w-xs text-xs text-zinc-300">{subtitle}</p>}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Scroll Reveal Container                                                 */
/* -------------------------------------------------------------------------- */

export function ScrollReveal({
  children,
  delayMs = 0,
  className = '',
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`transition-all duration-500 ease-out ${
        shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      } ${className}`}
      style={{ transitionDelay: `${delayMs}ms` }}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Double-Check Delete Confirmation Modal                                  */
/* -------------------------------------------------------------------------- */

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  open,
  title,
  description,
  confirmLabel = 'Yes, Delete',
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  return (
    <SpringSheet
      open={open}
      onClose={busy ? () => {} : onCancel}
      variant="modal"
      maxWidth="max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-400/30 bg-red-500/12 text-red-400">
            <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-white">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">{description}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              haptics.tap();
              onCancel();
            }}
            className="btn-press rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              haptics.warning();
              onConfirm();
            }}
            className="btn-press rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Deleting...' : confirmLabel}
          </button>
        </div>
      </div>
    </SpringSheet>
  );
}

