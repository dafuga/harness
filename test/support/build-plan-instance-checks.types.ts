import type { checkDesignPlan } from '../../src/commands/development-tooling/build-command/checkDesignPlan';

type Check = Parameters<typeof checkDesignPlan>;
/** One picture's row of the plan check record, with the elements it was cut from. */
export type Receipt = Check[3][number] & { elementIds: string[]; separate: boolean };
/** A finished plan as its run folder holds it. */
export type Saved = { plan: Check[1]; table: string; visual: Receipt[] };
