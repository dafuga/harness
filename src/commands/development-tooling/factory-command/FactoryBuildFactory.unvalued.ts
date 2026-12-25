import listed from '../../../../scripts/shared-checks/unvaluedSteps.json' with { type: 'json' };
import unchecked from '../../../../scripts/shared-checks/uncheckedRequestSteps.json' with { type: 'json' };
import { replayJudgeBuiltFactory } from './factoryBuildReplayJudge';

/** Built steps that had no expected values when the judge began to need them. Only shrinks. */
export const unvaluedSteps: ReadonlySet<string> = new Set(listed);

/** Built steps whose outside calls no case stated when the judge began to compare them. Only shrinks. */
export const uncheckedRequestSteps: ReadonlySet<string> = new Set(unchecked);

type GatedPart = { stepId: string; status: string; requestsUnchecked?: boolean };

/**
 * A listed step with no expected values, or with requests not checked, may land; it is counted and
 * never counted as passed. A step on the request list whose calls are now compared must leave it.
 */
export function gateReplay(
	factory: string,
	parts: GatedPart[],
	allowed: ReadonlySet<string> = unvaluedSteps,
	unread: ReadonlySet<string> = uncheckedRequestSteps
) {
	const named = parts.map((part) => ({ ...part, name: `${factory}/${part.stepId}` }));
	const unvalued = named.filter((p) => p.status === 'no-expected-values' && allowed.has(p.name));
	const notChecked = named.filter((p) => p.requestsUnchecked);
	const excused = (p: (typeof named)[number]) =>
		p.status === 'passed' || p.status === 'requests-not-checked' || unvalued.includes(p);
	const blocking = [
		...named.filter((p) => !excused(p)).map((p) => `${p.stepId} ${p.status}`),
		...notChecked.filter((p) => !unread.has(p.name)).map((p) => `${p.stepId} requests-not-checked`),
		...named
			.filter((p) => p.status === 'passed' && unread.has(p.name))
			.map((p) => `${p.stepId} is checked now: remove it from uncheckedRequestSteps.json`)
	];
	return { blocking, unvalued: unvalued.length, notChecked: notChecked.length };
}

/** The unit engine's replay: throws on anything but a pass or a listed gap. */
export async function judgeUnitFactory(root: string, name: string): Promise<void> {
	const { parts } = await replayJudgeBuiltFactory(name, { root });
	const { blocking, unvalued, notChecked } = gateReplay(name, parts);
	if (unvalued) console.log(`${name}: ${unvalued} steps with no expected values yet (not passed)`);
	if (notChecked)
		console.log(`${name}: ${notChecked} steps with requests not checked (not passed)`);
	if (blocking.length) throw Error(`Mock replay failed ${name}: ${blocking.join(', ')}`);
}
