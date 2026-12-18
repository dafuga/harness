function planError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function str(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

export async function executeHandlePlanStates(input: Record<string, unknown>, deps: { plans: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const plansRaw = input['plans-with-progress'];
  const detailRaw = input['plan-detail'];

  if (plansRaw === undefined || plansRaw === null || !Array.isArray(plansRaw)) {
    throw planError('EMPTY_PLANS', 'No plans available: plans-with-progress is missing or not an array');
  }

  if (plansRaw.length === 0) {
    const plan = isRecord(detailRaw) ? detailRaw : null;
    return {
      'plan-state': {
        state: 'empty',
        plans: [],
        plan,
        selectedPlan: plan,
        totalPlans: 0,
        totalTickets: plan ? num(plan['totalTickets'], 0) : 0,
        completedTickets: plan ? num(plan['completedTickets'], 0) : 0,
        pendingTickets: plan ? num(plan['pendingTickets'], 0) : 0,
        progressPercent: plan ? num(plan['progressPercent'], 0) : 0,
        progress: {
          totalTickets: plan ? num(plan['totalTickets'], 0) : 0,
          completedTickets: plan ? num(plan['completedTickets'], 0) : 0,
          pendingTickets: plan ? num(plan['pendingTickets'], 0) : 0,
          progressPercent: plan ? num(plan['progressPercent'], 0) : 0,
        },
        progressText: plan ? str(plan['progressText'], 'done 0 of 0') : 'done 0 of 0',
        doneText: plan ? str(plan['doneText'], 'done 0 of 0') : 'done 0 of 0',
        summaryText: plan ? str(plan['summaryText'], 'No plans') : 'No plans',
        openSteps: plan && Array.isArray(plan['openSteps']) ? plan['openSteps'] : [],
        openStepsCount: plan ? num(plan['openStepsCount'], 0) : 0,
      },
    };
  }

  if (!isRecord(detailRaw) || typeof detailRaw['id'] !== 'string' || (detailRaw['id'] as string).trim().length === 0) {
    throw planError('PLAN_UNAVAILABLE', 'Plan unavailable: plan-detail is missing or invalid');
  }
  const detail = detailRaw;
  const progress = isRecord(detail['progress']) ? (detail['progress'] as Record<string, unknown>) : {};
  const sumFromPlans = (key: string): number => plansRaw.reduce((acc: number, p: unknown) => acc + (isRecord(p) ? num(p[key], 0) : 0), 0);
  const totalTickets = num(detail['totalTickets'], num(progress['totalTickets'], sumFromPlans('totalTickets')));
  const completedTickets = num(detail['completedTickets'], num(progress['completedTickets'], sumFromPlans('completedTickets')));
  const pendingTickets = num(detail['pendingTickets'], num(progress['pendingTickets'], totalTickets - completedTickets));
  const progressPercent = num(detail['progressPercent'], num(progress['progressPercent'], totalTickets > 0 ? Math.round((completedTickets / totalTickets) * 100) : 0));
  const title = str(detail['title'], str(detail['id'] as string, 'Plan'));
  const progressText = str(detail['progressText'], str(detail['doneText'], `done ${completedTickets} of ${totalTickets}`));
  const doneText = str(detail['doneText'], progressText);
  const summaryText = str(detail['summaryText'], `${title} — done ${completedTickets} of ${totalTickets} (${progressPercent}%)`);
  const openSteps = Array.isArray(detail['openSteps']) ? detail['openSteps'] : [];
  return {
    'plan-state': {
      state: 'ready',
      plans: plansRaw,
      plan: detail,
      selectedPlan: detail,
      id: detail['id'],
      title,
      path: typeof detail['path'] === 'string' ? detail['path'] : null,
      totalPlans: plansRaw.length,
      totalTickets,
      completedTickets,
      pendingTickets,
      progressPercent,
      progress: { totalTickets, completedTickets, pendingTickets, progressPercent },
      progressText,
      doneText,
      summaryText,
      openSteps,
      openStepsCount: num(detail['openStepsCount'], openSteps.length),
    },
  };
}
