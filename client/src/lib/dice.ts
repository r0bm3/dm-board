export const DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;

export interface DieResult { sides: number; value: number; dropped?: boolean }
export interface TermResult { kind: "dice" | "flat"; sign: 1 | -1; label: string; dice?: DieResult[]; total: number }
export interface RollResult {
  id: string;
  formula: string;
  label?: string;
  terms: TermResult[];
  total: number;
  mode?: "adv" | "dis" | null;
  crit?: boolean;
  fumble?: boolean;
  at: number;
}

export function rollDie(sides: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / sides) * sides;
  let x: number;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return (x % sides) + 1;
}

/** Parses formulas like "3d6+2d8-1", "4d6kh3", "2d20kl1", "d20+5", "1d100". */
export function parseFormula(formula: string): { sign: 1 | -1; count: number; sides: number; keep?: { hi: boolean; n: number } ; flat?: number }[] | null {
  const f = formula.replace(/\s+/g, "").toLowerCase();
  if (!f) return null;
  const re = /^([+-]?)(?:(\d*)d(\d+|%)(?:(kh|kl)(\d+))?|(\d+))/;
  const out: any[] = [];
  let rest = f;
  while (rest.length) {
    const m = re.exec(rest);
    if (!m || m[0] === "") return null;
    const sign = m[1] === "-" ? -1 : 1;
    if (out.length > 0 && !m[1]) return null;
    if (m[6] !== undefined) out.push({ sign, flat: Number(m[6]) });
    else {
      const count = m[2] ? Number(m[2]) : 1;
      const sides = m[3] === "%" ? 100 : Number(m[3]);
      if (count < 1 || count > 200 || sides < 2 || sides > 1000) return null;
      out.push({ sign, count, sides, keep: m[4] ? { hi: m[4] === "kh", n: Math.max(1, Math.min(count, Number(m[5]))) } : undefined });
    }
    rest = rest.slice(m[0].length);
  }
  return out.length ? out : null;
}

export function roll(formula: string, opts: { label?: string; mode?: "adv" | "dis" | null } = {}): RollResult | null {
  let f = formula;
  // Advantage/disadvantage converts the first single d20 into 2d20kh1 / 2d20kl1
  if (opts.mode) {
    f = f.replace(/(^|[+-])1?d20(?![0-9k])/, (_m, p) => `${p}2d20${opts.mode === "adv" ? "kh1" : "kl1"}`);
  }
  const parsed = parseFormula(f);
  if (!parsed) return null;
  const terms: TermResult[] = parsed.map((t) => {
    if (t.flat !== undefined) return { kind: "flat", sign: t.sign, label: String(t.flat), total: t.flat * t.sign };
    const dice: DieResult[] = Array.from({ length: t.count }, () => ({ sides: t.sides, value: rollDie(t.sides) }));
    if (t.keep) {
      const order = dice.map((d, i) => ({ v: d.value, i })).sort((a, b) => (t.keep!.hi ? b.v - a.v : a.v - b.v));
      const keepIdx = new Set(order.slice(0, t.keep.n).map((o) => o.i));
      dice.forEach((d, i) => { if (!keepIdx.has(i)) d.dropped = true; });
    }
    const sum = dice.filter((d) => !d.dropped).reduce((a, d) => a + d.value, 0);
    return { kind: "dice", sign: t.sign, label: `${t.count}d${t.sides}${t.keep ? (t.keep.hi ? "kh" : "kl") + t.keep.n : ""}`, dice, total: sum * t.sign };
  });
  const d20s = terms.flatMap((t) => (t.dice ?? []).filter((d) => d.sides === 20 && !d.dropped));
  const onlyOneD20 = d20s.length === 1;
  return {
    id: Math.random().toString(36).slice(2),
    formula: formula.replace(/\s+/g, ""),
    label: opts.label,
    terms,
    total: terms.reduce((a, t) => a + t.total, 0),
    mode: opts.mode ?? null,
    crit: onlyOneD20 && d20s[0].value === 20,
    fumble: onlyOneD20 && d20s[0].value === 1,
    at: Date.now(),
  };
}

/** Build a formula from a dice pool: {20:1, 6:3} + mod → "1d20+3d6+5" */
export function poolToFormula(pool: Record<number, number>, mod: number): string {
  const parts = Object.entries(pool)
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([s, n]) => `${n}d${s}`);
  let f = parts.join("+");
  if (mod) f += (mod > 0 ? "+" : "-") + Math.abs(mod);
  return f.replace(/^\+/, "");
}

/** Replace inline dice like [[2d6+1]] or "1d4+1" in event text with rolled values */
export function rollInline(text: string): string {
  return text.replace(/\[\[([^\]]+)\]\]/g, (_m, f) => {
    const r = roll(f);
    return r ? `${r.total} (${f})` : f;
  });
}
