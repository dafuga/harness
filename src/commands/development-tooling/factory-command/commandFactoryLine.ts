// @harness-uid u_kw7hf3onif
import { builtinFactoryRoot } from './factoryRunLoad';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
	FactoryLineRunner,
	validateFactorySpec,
	type FactorySpec,
	type FactoryRunStepReceipt,
	type FactoryStepImplementation
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';

/** Host steps are bound here, never loaded from the project being built. */
export async function runCommandLine(
	config: {
		name: 'FactoryPlanFactory' | 'FactoryBuildFactory';
		budgetUsd: number;
		onReceipt?: (receipt: FactoryRunStepReceipt) => void;
	},
	inputs: Record<string, unknown>,
	steps: Record<string, FactoryStepImplementation>,
	grants: Record<string, string[]>
) {
	const { name, budgetUsd } = config;
	const spec = commandSpec(name);
	if (spec.steps.map((s) => s.id).join() !== Object.keys(steps).join())
		throw new ExpectedCliError(name + ' step mismatch');
	validateSteps(spec, grants);
	const runner = new FactoryLineRunner({
		spec: { ...spec, budget: { ...spec.budget, maxRunUsd: budgetUsd, reserveBeforeCallUsd: 0 } },
		steps,
		guard: {
			enter: ({ step }) =>
				Object.hasOwn(steps, step.id)
					? { allowed: true, actions: {} }
					: { allowed: false, reason: 'Unknown host step' }
		}
	});
	const result = await runner.start({ runId: randomUUID(), inputs }).result;
	for (const receipt of result.receipts) config.onReceipt?.(receipt);
	if (result.status !== 'passed') {
		const failure = result.receipts.find((r) => r.result === 'failed');
		throw new ExpectedCliError(
			name +
				' failed at ' +
				failure?.stepId +
				': ' +
				(failure?.error ?? result.error ?? result.status)
		);
	}
	return result.data;
}

function commandSpec(name: string) {
	const file = join(builtinFactoryRoot(), 'designs', 'factories', name, 'factory.json');
	const checked = validateFactorySpec(JSON.parse(readFileSync(file, 'utf8')));
	const spec = checked.spec;
	if (!checked.valid || spec?.name !== name)
		throw new ExpectedCliError(name + ' invalid: ' + checked.errors.join('; '));
	return spec;
}
function isAllowedStepKind(step: FactorySpec['steps'][number]): boolean {
	return (
		step.kind === 'code' ||
		(step.kind === 'call-factory' && step.callFactory?.factory === 'FactoryReferenceCheckFactory')
	);
}

function validateSteps(spec: FactorySpec, grants: Record<string, string[]>) {
	const { name } = spec;
	for (const [index, step] of spec.steps.entries()) {
		if (index && !step.after?.includes(spec.steps[index - 1].id))
			throw new ExpectedCliError(name + ' missing dependency for ' + step.id);
		const declared = step.outsideActions ?? [];
		if (
			!isAllowedStepKind(step) ||
			declared.join() !== (grants[step.id] ?? []).join() ||
			declared.some((action) => !spec.permissions.some((p) => p.action === action))
		)
			throw new ExpectedCliError('Undeclared command action for ' + step.id);
	}
}
