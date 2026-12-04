import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { rejudgeBundles } from '../../../src/commands/development-tooling/build-command/eyeRejudge';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, scripted, strictRows, tierOne, tooStrict } from './partEyeFixture';

/*
 * The New reminder dialog frame (HubNewReminderDialog layout-1) as its verdict stores it: the
 * frame draws a header of its own above its body, so the dialog-body slot sits 76px lower and
 * 11px further left than the design has it. That moves whatever a page puts in the dialog: a
 * real fault, which no picture review may excuse.
 */
const slotRow = {
	...failed('slot', 'slot:dialog-body'),
	expected:
		'the placeholder child passed as `children` fills the dialog-body slot: 456x386 px at 492,287 on the artboard (each side within 2px or 4%)',
	seen: '456x386 px at 481,363'
};
const frame = (seen?: { x: number; y: number; width: number; height: number }): PartReport => ({
	...tierOne([...strictRows(), slotRow]),
	...{ part: 'Dialog frame', kind: 'component' },
	advisory: {
		design: { x: 480, y: 275, width: 480, height: 410 },
		built: { x: 0, y: 0, width: 480, height: 960 }
	},
	shell: {
		...{ name: 'dialog-body', from: 'plan' },
		box: { x: 492, y: 287, width: 456, height: 386 },
		...(seen ? { seen } : {})
	} as PartReport['shell']
});

async function rejudged(report: PartReport) {
	return withTempDir('eye-rejudge-slot-reason-', async (root) => {
		const folder = join(root, 'HubNewReminderDialog__layout-1');
		await mkdir(folder, { recursive: true });
		await writeFile(join(folder, 'design.png'), syntheticPng(480, 410));
		await writeFile(join(folder, 'built.png'), syntheticPng(480, 960));
		await writeFile(join(folder, 'verdict.json'), JSON.stringify(report));
		const { reviewer, calls } = scripted(tooStrict);
		const [row] = await rejudgeBundles([folder], { reviewer: () => reviewer });
		return { row, calls };
	});
}

describe('the reason a slot row stays a fail', () => {
	test('it says where the slot sits in the built part and where the design has it', async () => {
		const { row, calls } = await rejudged(frame({ x: 481, y: 363, width: 456, height: 386 }));
		expect([row.outcome, calls.length]).toEqual(['not-reviewable', 0]);
		expect(row.reason).toBe(
			'the dialog-body slot sits at 1,88 in the built part, the design has it at 12,12 (76px lower, 11px further left), so what a page puts in it moves: 1 slot row can never be excused by eye'
		);
	});

	test('a slot of another size says so too', async () => {
		const { row } = await rejudged(frame({ x: 492, y: 287, width: 456, height: 300 }));
		expect(row.reason).toBe(
			'the dialog-body slot is 456x300 px in the built part, the design has it 456x386 px, so what a page puts in it moves: 1 slot row can never be excused by eye'
		);
	});

	test('a slot the layout never rendered', async () => {
		const { row } = await rejudged(frame());
		expect(row.reason).toBe(
			'the layout does not render what it is given in the dialog-body slot: 1 slot row can never be excused by eye'
		);
	});
});
