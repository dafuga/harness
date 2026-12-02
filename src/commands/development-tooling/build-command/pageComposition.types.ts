import type { buildPlanDetails } from './buildPlanDetails';

export type Bindings = NonNullable<Awaited<ReturnType<typeof buildPlanDetails>>>['parts'];
