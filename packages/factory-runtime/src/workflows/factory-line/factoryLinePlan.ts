// @harness-uid u_tmu2vzl4j5
import type {
	FactoryParallelGroup,
	FactorySpec,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryLinePlan } from './factoryLineRun.types';

export function planFactoryLine(spec: FactorySpec): FactoryLinePlan {
	const groups = new Map((spec.parallelGroups ?? []).map((group) => [group.id, group]));
	const groupOf = new Map<string, FactoryParallelGroup>();
	const members = new Map<string, string[]>();
	for (const step of spec.steps) {
		const group = step.parallelGroup ? groups.get(step.parallelGroup) : undefined;
		if (!group) continue;
		groupOf.set(step.id, group);
		members.set(group.joinStep, [...(members.get(group.joinStep) ?? []), step.id]);
	}
	const upstream = new Map<string, string[]>();
	for (const step of spec.steps) {
		const ids = [...(step.after ?? []), ...(step.join ?? []), ...(members.get(step.id) ?? [])];
		upstream.set(step.id, [...new Set(ids)]);
	}
	return { steps: new Map(spec.steps.map((step) => [step.id, step])), upstream, groupOf };
}

/** Total tries for a step: `retry:N` gives N + 1, `retries.maxAttempts` may ask for more. */
export function attemptLimit(step: FactoryStep): number {
	const match = /^retry:(\d+)$/.exec(step.failurePolicy ?? '');
	const fromPolicy = match ? Number(match[1]) + 1 : 1;
	return Math.max(fromPolicy, step.retries?.maxAttempts ?? 1);
}

/** Only `continue` lets the line go on after a step fails; `stop` and an exhausted `retry:N` stop it. */
export function stopsLineOnFailure(step: FactoryStep): boolean {
	return step.failurePolicy !== 'continue';
}
