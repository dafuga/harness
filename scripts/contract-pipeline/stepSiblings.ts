// @harness-uid u_h2cj5iwl23
import type { StepCase } from './stepAssemble';
import { runLimited } from './stepLimit';

type Outcome = { name: string; ok: boolean; body: string };

/** What a second try of a row starts from: its last result and rows of the same file that passed. */
export interface SiblingRetry<T extends Outcome> {
	from: T;
	examples: { name: string; body: string }[];
}

/**
 * Second pass over the rows that did not pass. A proven row of the same file shows the fixture,
 * the mount call and the way values are read that really work here, which a failing row lacked.
 */
export async function retryWithSiblings<T extends Outcome>(
	cases: StepCase[],
	outcomes: T[],
	width: number,
	build: (test: StepCase, index: number, retry: SiblingRetry<T>) => Promise<T>
): Promise<T[]> {
	const proven = outcomes.filter((outcome) => outcome.ok && outcome.body);
	if (!proven.length || proven.length === outcomes.length) return outcomes;
	return runLimited(cases, width, (test, index) => {
		const from = outcomes[index];
		if (from.ok) return Promise.resolve(from);
		return build(test, index, { from, examples: siblings(cases, proven, test) });
	});
}

/** Up to two proven rows, same lane first, shortest first. */
function siblings(cases: StepCase[], proven: Outcome[], test: StepCase) {
	const lane = (name: string) => cases.find((row) => row.name === name)?.browser === test.browser;
	return [...proven]
		.sort((a, b) => Number(lane(b.name)) - Number(lane(a.name)) || a.body.length - b.body.length)
		.slice(0, 2)
		.map(({ name, body }) => ({ name, body }));
}
