export async function executeLoadCount4(input: Record<string, unknown>, deps: { apiRequest: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== 'object') {
    throw fail('PLANS_UNAVAILABLE', 'Plans are unavailable: input is missing.');
  }
  const plans = (input as Record<string, unknown>).plans;
  if (plans === undefined || plans === null) {
    throw fail('PLANS_UNAVAILABLE', 'Plans are unavailable: plans input is missing.');
  }
  if (!Array.isArray(plans)) {
    throw fail('PLANS_INVALID', 'Plans are invalid: plans must be an array.');
  }
  for (const plan of plans) {
    if (plan === null || plan === undefined || Array.isArray(plan)) {
      throw fail('PLANS_INVALID', 'Plans are invalid: each plan must be a valid plan entry.');
    }
  }
  void deps;
  return { count4: plans.length };
}
