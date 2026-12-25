import { CheckCircle, Warning, WarningCircle } from "@phosphor-icons/react";
import { animate, AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, type ReactNode } from "react";

export const EASE = [0.16, 1, 0.3, 1] as const;

export function PageHeader({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ed-section-header">
      <div>
        <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">{title}</h1>
        <p className="mt-1.5 text-xs" style={{ color: "var(--ed-sub)" }}>
          {children}
        </p>
      </div>
      {action}
    </div>
  );
}

export function Switch({
  on,
  onChange,
  label,
  disabled,
  tone = "var(--ed-accent)",
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
  tone?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40"
      style={{
        backgroundColor: on ? tone : "var(--ed-surface-border)",
        justifyContent: on ? "flex-end" : "flex-start",
      }}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 520, damping: 34 }}
        className="h-5 w-5 rounded-full"
        style={{ backgroundColor: "var(--ed-bg)" }}
      />
    </button>
  );
}

/** A labelled slider whose track fills up to the value. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const fill = max > min ? ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="ed-slider"
      style={{ "--fill": `${fill}%` } as React.CSSProperties}
    />
  );
}

export type NoticeKind = "ok" | "warn" | "error";

const NOTICE = {
  ok: { Icon: CheckCircle, color: "var(--ed-ok)", background: "var(--ed-ok-soft)" },
  warn: { Icon: Warning, color: "var(--ed-warn)", background: "var(--ed-warn-soft)" },
  error: { Icon: WarningCircle, color: "var(--ed-danger)", background: "var(--ed-danger-soft)" },
};

/** One message at a time, sliding open in place. */
export function Notice({ kind, children }: { kind: NoticeKind; children: ReactNode }) {
  const { Icon, color, background } = NOTICE[kind];
  return (
    <AnimatePresence initial={false}>
      {children && (
        <motion.div
          role={kind === "error" ? "alert" : "status"}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE }}
          className="overflow-hidden"
        >
          <div
            className="flex items-start gap-2.5 rounded-lg px-4 py-3 text-xs leading-relaxed"
            style={{ color, backgroundColor: background }}
          >
            <Icon size={15} weight="fill" className="mt-0.5 shrink-0" />
            <div>{children}</div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A number that glides to its new value instead of jumping. */
export function Ticker({ value, format }: { value: number; format: (value: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const reduced = useReducedMotion();
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const write = (v: number) => {
      shown.current = v;
      if (ref.current) ref.current.textContent = formatRef.current(v);
    };
    if (reduced) {
      write(value);
      return;
    }
    const controls = animate(shown.current, value, { duration: 0.6, ease: EASE, onUpdate: write });
    return () => controls.stop();
  }, [value, reduced]);

  return <span ref={ref}>{format(shown.current)}</span>;
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="py-20">
      <h2 className="font-display text-2xl font-bold">{title}</h2>
      <p className="mt-2 max-w-[58ch] text-sm leading-relaxed" style={{ color: "var(--ed-sub)" }}>
        {children}
      </p>
    </div>
  );
}
