import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	EyePair,
	EyeReviewer
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import type {
	PartReport,
	RowFailure
} from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { syntheticPng } from '../../support/syntheticPng';

/** One failed tier-1 row of a check kind, as the tester words them. */
export const failed = (check: RowFailure['check'], row = 'e212'): RowFailure => ({
	...{ row, check, viewport: '1440x960' },
	expected: `the ${check} of ${row} as the design has it`,
	seen: `another ${check}`
});

/** The two rows the Touch ID confirm button failed on: an icon and the pixel backstop. */
export const strictRows = (): RowFailure[] => [
	{
		...failed('look'),
		expected: 'the icon (e212) drawn as the design has it',
		seen: 'another icon'
	},
	{ ...failed('picture', 'shared-5.png'), seen: '12% without one, mostly within 201x33 px' }
];

/** A part report as tier 1 leaves it: failed when it holds a row, with no picture proof yet. */
export const tierOne = (failures: RowFailure[] = strictRows()): PartReport => ({
	...{ part: 'Touch ID confirm button', kind: 'component', rows: 1 },
	target: 'packages/hub/src/components/shared-primitives/TouchIDConfirmButton.svelte',
	verdict: failures.length ? 'fail' : 'pass',
	...{ failures, notes: [], screenshots: [] }
});

/** The picture pair of a report, written into a folder: the design crop and the built picture. */
export async function pictured(folder: string, report: PartReport, built = syntheticPng(40, 20)) {
	await mkdir(folder, { recursive: true });
	const [crop, shot] = [join(folder, 'shared-5.png'), join(folder, 'shared-5.built-40x20.png')];
	await writeFile(crop, syntheticPng(42, 21));
	await writeFile(shot, built);
	report.picture = { crop, built: shot } as PartReport['picture'];
	return report;
}

export const tooStrict = {
	verdict: 'too-strict',
	reason: 'The icon and label match; only antialiasing differs.',
	realRows: []
};
export const real = (...realRows: number[]) => ({
	verdict: 'real',
	reason: 'The header text "Review request" is missing: show it.',
	realRows
});

/**
 * A fake reviewer that gives one scripted reply, or throws it, and counts what it was shown. It
 * says of a review what it is told to: its cost, how long it ran and how much it thought.
 */
export function scripted(
	reply: unknown,
	more: Partial<EyeReviewer> & { costUsd?: number; seconds?: number; thoughtTokens?: number } = {}
) {
	const calls: EyePair[] = [];
	const { costUsd, seconds, thoughtTokens, ...named } = more;
	const spent = Object.fromEntries(
		Object.entries({ costUsd, seconds, thoughtTokens }).filter(([, value]) => value !== undefined)
	);
	const reviewer: EyeReviewer = {
		...{ model: 'claude-sonnet-5-5', effort: 'high' },
		...named,
		review: async (pair) => {
			calls.push(pair);
			if (reply instanceof Error) throw reply;
			return { data: reply, ...spent };
		}
	};
	return { reviewer, calls };
}
