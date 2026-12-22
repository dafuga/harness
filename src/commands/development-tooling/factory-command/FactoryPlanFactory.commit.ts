// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { readApprovedFactoryDesign } from './factoryPlanApproval';
import type { FactoryPlanReceipt } from './factoryPlan.types';

const TRACKER_ID = /^[a-z0-9]{6,10}$/;

/**
 * What commit-request-approval requires before it commits: a tracker item id, a plan coverage
 * report that says complete, and the design planning started from.
 */
export function requireCommittable(
	name: string,
	item: string | undefined,
	inputs: Record<string, unknown>
): void {
	if (!TRACKER_ID.test(item ?? ''))
		throw new ExpectedCliError('no item: pass --item <tracker id> to send the review question.');
	const coverage = (inputs.planJson as FactoryPlanReceipt | undefined)?.coverage;
	if (coverage?.complete !== true)
		throw new ExpectedCliError('Factory plan refused: no passed coverage report.');
	const current = readApprovedFactoryDesign(inputs.root as string, name);
	if (JSON.stringify(current.spec) !== JSON.stringify(inputs.checkedDesign))
		throw new ExpectedCliError('Design changed during planning');
}
