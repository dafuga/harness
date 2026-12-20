export async function executeComputeHeadlineNumber(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const parseNum = (v: unknown): number | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') {
      const t = v.trim().replace(/%$/, '').trim();
      if (t === '') return null;
      const n = Number(t);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('NOT_MEASURED', 'missing deduplicated-readings');
  let raw: unknown = input['deduplicated-readings'];
  if (raw === undefined) raw = input['deduplicatedReadings'];
  if (raw === undefined) raw = input['deduplicated_readings'];
  if (raw === undefined) raw = input['readings'];
  if (raw === undefined || raw === null) fail('NOT_MEASURED', 'missing deduplicated-readings');
  const wrapperKeys = ['readings', 'items', 'data', 'values', 'results', 'records', 'subscriptions', 'percentages', 'deduplicatedreadings'];
  const toArray = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value;
    if (isObj(value)) {
      for (const entry of Object.entries(value)) {
        if (wrapperKeys.includes(norm(entry[0])) && (Array.isArray(entry[1]) || isObj(entry[1]))) return toArray(entry[1]);
      }
      const entries = Object.entries(value);
      const vals = entries.map((e) => e[1]);
      const ownKeys = entries.map((e) => norm(e[0]));
      const readingKeys = ['subscriptionid', 'weeklypercentage', 'weeklypercent', 'percentage', 'percent', 'timestamp', 'period', 'weekly', 'pct'];
      const hasReadingKey = ownKeys.some((k) => readingKeys.includes(k));
      if (!hasReadingKey && vals.length > 0 && vals.every((v) => typeof v === 'number' || typeof v === 'string')) return vals;
      if (!hasReadingKey && vals.length > 0 && vals.every((v) => isObj(v) || Array.isArray(v))) return vals;
      return [value];
    }
    return [value];
  };
  const items = toArray(raw);
  type Cand = { score: number; value: number; percentKey: boolean; weekly: boolean };
  const chosen: Cand[] = [];
  const fallbackValues: number[] = [];
  let sawIneligible = false;
  let sawUnmeasuredSubscription = false;
  const topHasSubscription = Object.keys(input).some((k) => norm(k) === 'subscriptionid');
  const scoreCandidate = (leaf: string, path: string[]): number => {
    const parents = path.slice(0, -1);
    const parentWeekly = parents.some((p) => p.includes('weekly') || p === 'week' || p === 'weeks');
    const leafWeekly = leaf.includes('weekly') || leaf === 'week';
    const leafPercent = leaf.includes('percent') || leaf.includes('pct');
    if (leafWeekly && leafPercent) return 100;
    if (leafWeekly && leaf === 'weekly') return 90;
    if (parentWeekly && leafPercent) return 85;
    if (leafWeekly && (leaf.includes('usage') || leaf.includes('used') || leaf.includes('utilization') || leaf.includes('quota'))) return 80;
    if (leafWeekly) return 70;
    if (parentWeekly && (leaf === 'value' || leaf === 'score' || leaf === 'usage' || leaf.includes('used') || leaf.includes('utilization') || leaf.includes('quota'))) return 60;
    if (leafPercent) return 50;
    if (parents.some((p) => p.includes('usage') || p.includes('quota') || p.includes('window')) && (leaf === 'value' || leaf === 'score')) return 20;
    return 0;
  };
  for (const item of items) {
    const direct = parseNum(item);
    if (direct !== null) {
      if (direct >= 0) chosen.push({ score: 50, value: direct, percentKey: true, weekly: false });
      continue;
    }
    if (!isObj(item) && !Array.isArray(item)) continue;
    let subscriptionPresent = false;
    let percentNull = false;
    let sessionPercentPresent = false;
    let skip = false;
    let unmeasured = false;
    let weeklyPeriod = false;
    let nonWeeklyPeriod = false;
    const localFallback: number[] = [];
    if (isObj(item)) {
      for (const entry of Object.entries(item)) {
        const nk = norm(entry[0]);
        const v = entry[1];
        if (nk === 'subscriptionid' && typeof v === 'string' && v !== '') subscriptionPresent = true;
        if ((nk === 'fresh' || nk === 'isfresh') && v === false) skip = true;
        if ((nk === 'stale' || nk === 'isstale') && v === true) skip = true;
        if ((nk === 'expired' || nk === 'isexpired') && v === true) skip = true;
        if ((nk === 'eligible' || nk === 'iseligible') && v === false) skip = true;
        if ((nk === 'measured' || nk === 'ismeasured') && v === false) { skip = true; unmeasured = true; }
        if (nk === 'agedays' || nk === 'ageindays' || nk === 'daysago') { const n = parseNum(v); if (n !== null && n > 7) skip = true; }
        if (typeof v === 'string') {
          const low = v.toLowerCase();
          const lowNorm = norm(v);
          if (nk === 'freshness' && (low.includes('stale') || low.includes('expired'))) skip = true;
          if (nk === 'status' && (lowNorm.includes('stale') || lowNorm.includes('expired') || lowNorm.includes('unmeasured') || lowNorm.includes('notmeasured') || lowNorm.includes('missing') || lowNorm.includes('nodata'))) { skip = true; if (lowNorm.includes('unmeasured') || lowNorm.includes('notmeasured')) unmeasured = true; }
          if ((nk === 'status' || nk === 'state') && low.includes('session')) nonWeeklyPeriod = true;
          const isPeriodKey = nk.includes('period') || nk.includes('window') || nk.includes('timeframe') || nk.includes('granularity') || nk === 'type' || nk === 'kind' || nk === 'scope' || nk === 'bucket';
          if (isPeriodKey) {
            if (low.includes('week')) weeklyPeriod = true;
            else if (low.includes('session') || low.includes('daily') || low.includes('month') || low.includes('hour') || low === 'day') nonWeeklyPeriod = true;
          }
        }
      }
    }
    if (skip) {
      sawIneligible = true;
      if (unmeasured && subscriptionPresent) sawUnmeasuredSubscription = true;
      continue;
    }
    const candidates: Cand[] = [];
    const visit = (node: unknown, path: string[], depth: number): void => {
      if (depth > 5) return;
      if (Array.isArray(node)) { for (const el of node) visit(el, path, depth + 1); return; }
      if (!isObj(node)) return;
      for (const entry of Object.entries(node)) {
        const nk = norm(entry[0]);
        const v = entry[1];
        if (nk === 'subscriptionid' && typeof v === 'string' && v !== '') subscriptionPresent = true;
        const newPath = path.concat([nk]);
        const excluded = newPath.some((p) => (p.includes('session') || p.includes('daily') || p.includes('monthly') || p.includes('hourly')) && !p.includes('weekly'));
        const n = parseNum(v);
        const leafPercent = nk.includes('percent') || nk.includes('pct');
        const leafWeekly = nk.includes('weekly') || nk === 'week';
        if (v === null && leafPercent && !excluded) percentNull = true;
        if (leafPercent && nk.includes('session')) sessionPercentPresent = true;
        if (n !== null && n >= 0) {
          if (!excluded) {
            localFallback.push(n);
            const score = scoreCandidate(nk, newPath);
            if (score > 0) candidates.push({ score, value: n, percentKey: leafPercent, weekly: leafWeekly || newPath.slice(0, -1).some((p) => p.includes('weekly') || p === 'week') });
          }
        }
        if (isObj(v) || Array.isArray(v)) visit(v, newPath, depth + 1);
      }
    };
    visit(item, [], 0);
    let pool = candidates;
    if (nonWeeklyPeriod && !weeklyPeriod) pool = candidates.filter((c) => c.weekly);
    if (pool.length === 0) {
      const explicit = percentNull || sessionPercentPresent || nonWeeklyPeriod || unmeasured || candidates.length > 0;
      if (explicit) {
        sawIneligible = true;
        if (subscriptionPresent && (unmeasured || percentNull)) sawUnmeasuredSubscription = true;
      } else {
        for (const n of localFallback) fallbackValues.push(n);
      }
      continue;
    }
    let best = pool[0] as Cand;
    for (const c of pool) if (c.score > best.score) best = c;
    chosen.push(best);
  }
  if (chosen.length > 0) {
    const allWithinUnit = chosen.every((c) => c.value >= 0 && c.value <= 1) && chosen.some((c) => c.value > 0 && c.value < 1);
    let sum = 0;
    for (const c of chosen) {
      let effective = c.value;
      if (allWithinUnit) effective = c.value * 100;
      else if (!c.percentKey && c.value >= 0 && c.value <= 1) effective = c.value * 100;
      sum += effective;
    }
    const rounded = Math.round(sum / chosen.length);
    return { 'headline-number': rounded === 0 ? 0 : rounded };
  }
  if (sawUnmeasuredSubscription) fail('SUBSCRIPTION_NOT_MEASURED', 'subscription has no measured fresh weekly percentage');
  if (sawIneligible) fail('NOT_MEASURED', 'no eligible fresh weekly percentage');
  if (items.length === 0) {
    if (topHasSubscription) fail('SUBSCRIPTION_NOT_MEASURED', 'subscription has no measured fresh weekly percentage');
    fail('NOT_MEASURED', 'no eligible fresh weekly percentage');
  }
  if (fallbackValues.length > 0) {
    const allWithinUnit = fallbackValues.every((v) => v >= 0 && v <= 1) && fallbackValues.some((v) => v > 0 && v < 1);
    let sum = 0;
    for (const v of fallbackValues) sum += allWithinUnit ? v * 100 : v;
    const rounded = Math.round(sum / fallbackValues.length);
    return { 'headline-number': rounded === 0 ? 0 : rounded };
  }
  fail('NOT_MEASURED', 'no eligible fresh weekly percentage');
}