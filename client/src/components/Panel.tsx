import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ title, icon, actions, children, className, bodyClassName, testId }: { title: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; testId?: string }) {
  return (
    <section data-testid={testId} className={cn("flex min-w-0 flex-col rounded-lg border border-card-border bg-card", className)}>
      <header className="flex min-h-12 items-center justify-between gap-2 border-b border-card-border px-4 py-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-wide text-foreground">
          {icon && <span className="text-primary">{icon}</span>}
          <span className="truncate">{title}</span>
        </h2>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>
      <div className={cn("min-h-0 flex-1 p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
      {icon && <div className="text-muted-foreground/70">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-xs text-xs text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

/** Polyhedral die silhouettes */
export function DieIcon({ sides, className, label }: { sides: number; className?: string; label?: ReactNode }) {
  const shapes: Record<number, string> = {
    4: "M12 2 L22 20 L2 20 Z",
    6: "M4 4 H20 V20 H4 Z",
    8: "M12 1.5 L22 12 L12 22.5 L2 12 Z",
    10: "M12 1.5 L21.5 10 L12 22.5 L2.5 10 Z",
    12: "M12 1.8 L21.7 8.8 L18 20.5 H6 L2.3 8.8 Z",
    20: "M12 1.5 L21.5 7 V17 L12 22.5 L2.5 17 V7 Z",
    100: "M12 1.5 L21.5 10 L12 22.5 L2.5 10 Z",
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d={shapes[sides] ?? shapes[20]} fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      {label != null && <text x="12" y={sides === 4 ? 16.5 : 13} textAnchor="middle" dominantBaseline="middle" fontSize={String(label).length > 2 ? 6 : 7.5} fontWeight="700" fill="currentColor" fontFamily="var(--font-mono)">{label}</text>}
    </svg>
  );
}
