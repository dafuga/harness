export async function executeLoadCount4(input: Record<string, unknown>, deps: { apiRequest: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || input.plans === undefined || input.plans === null) {
    fail('PLANS_UNAVAILABLE', 'plans input is unavailable');
  }
  const plans = input.plans;
  if (!Array.isArray(plans)) {
    fail('PLANS_INVALID', 'plans must be an array');
  }
  for (const plan of plans) {
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
      fail('PLANS_INVALID', 'each plan must be an object');
    }
  }
  return { count4: plans.length };
}
