import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { judgeExistingFile } from '../../../src/commands/development-tooling/build-command/buildExistingJudge';
import type {
	BuildPart,
	TaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	fixRealRows,
	fixtureCheckArgv,
	partTesterWorkspace,
	realPlanFolder
} from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const files = 'packages/hub/src/components/shared-primitives';
const frame = ['Card frame', 'shared-primitives/ReusedFrame.svelte', 'component'];
const card = ['Progress card', 'shared-primitives/ReusedFrameCard.svelte', 'component'];
/** The parts above the frame that the build makes: its card, the card's section, the page. */
const above = JSON.stringify(['Progress card', 'Progress', 'HubListDetailPage']);
const grey = 'rgb(210,214,220)';
const errorLine = 'rgb(222,180,183)';
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

interface FixedPart {
	part: string;
	rows: object[];
	slots?: object[];
	style?: object;
}

/**
 * The fixed rows as the plan of HubHomePage has its Card frame: cropped at a whole card, so it
 * holds the card's texts as rows, with the style the design draws the frame in. The card built
 * on it is cropped at the same element and holds the same rows.
 */
function fix(border = grey) {
	fixRealRows(workspace.root);
	const path = join(workspace.root, rows);
	const fixed = JSON.parse(readFileSync(path, 'utf8')) as { parts: FixedPart[] };
	const named = (name: string) => fixed.parts.find((part) => part.part === name)!;
	const held = named('Card frame');
	held.rows = named('Progress card').rows;
	delete held.slots;
	held.style = {
		...{ id: 'e197', width: 400, height: 140, background: 'rgb(242,245,250)' },
		...{ border: { width: 1, line: 'solid', colour: border }, radius: 10 },
		padding: [16, 16, 16, 16]
	};
	writeFileSync(path, JSON.stringify(fixed));
}

async function judged(part: string[], stem: string, props: object, more: string[] = []) {
	const argv = [...fixtureCheckArgv(out, part, stem, props), ...more];
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	const failures = report.failures.map((row) => `${row.row} ${row.check}`);
	return { exit, failures, report };
}

const shown = {
	...{ title: 'Progress', figure: '5 of 12', unit: 'done' },
	status: '7 left · last change 18:36 by Family'
};

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
});
afterAll(() => workspace?.remove());

describe('a reused frame in Chromium, judged on its own rows', () => {
	test('held to the card’s texts it differs; left to the card that composes it, it passes', async () => {
		fix();
		const before = await judged(frame, 'frame-full', {});
		expect(before.exit).toBe(1);
		expect(before.failures).toEqual([
			...['e199 example', 'e201 example', 'e202 example', 'e206 example', 'e197 style']
		]);
		const after = await judged(frame, 'frame-own', {}, ['--reused', above]);
		expect(after).toMatchObject({ exit: 0, failures: [] });
		expect(after.report.notes.slice(0, 2)).toEqual([
			'Reused as it is from the shared component list, so judged on its own rows only: the style of e197 (background, border, corners, padding and text; not its size).',
			'Left to the part that composes it and is judged in full with this page\'s content (Progress card, Progress, HubListDetailPage): 4 content rows (e199 text "Progress", e201 text "5 of 12 done", e202 text "done", e206 text "7 left · last change 18:36 by Family"), the size that follows from them (400x140 in the design) and the picture against the design crop.'
		]);
	}, 240_000);

	test('a frame the design draws with another border differs, and no reviewer is asked', async () => {
		fix(errorLine);
		const more = ['--reused', above, '--eye-model', 'claude-sonnet-5-5:high'];
		const variant = await judged(frame, 'frame-variant', {}, more);
		expect(variant.exit).toBe(1);
		expect(variant.report.failures).toMatchObject([
			{
				...{ row: 'e197', check: 'style' },
				expected: `border 1px solid ${errorLine}, as the design draws this part (e197)`,
				seen: `border 1px solid ${grey}`
			}
		]);
		// A fail of visual rows goes to a model only with a picture pair: here none is taken.
		expect(variant.report.eyeReview).toBeUndefined();
		expect(variant.report.notes.join(' ')).toContain('eye review did not run: no picture pair');
	}, 240_000);
});

describe('what the reused frame was not held to', () => {
	test('the card built on the frame fails when a text inside the frame is wrong', async () => {
		fix();
		const uses = ['--uses', `${files}/ReusedFrame.svelte`];
		const right = await judged(card, 'card-right', shown, uses);
		expect(right).toMatchObject({ exit: 0, failures: [] });
		const wrong = await judged(card, 'card-wrong', { ...shown, figure: '6 of 12' }, uses);
		expect(wrong.exit).toBe(1);
		expect(wrong.report.failures).toContainEqual(
			expect.objectContaining({
				...{ row: 'e201', check: 'example' },
				expected: 'text "5 of 12 done" visible to a person'
			})
		);
	}, 240_000);

	test('the build’s own port passes it with no task, and the receipt line says what was left', async () => {
		fix();
		const made = (name: string, uses: string[], more: object = {}) =>
			({
				...{ name, kind: 'component', component: 'ReusedFrame', image: 'reused-frame.png' },
				...{ target: `${files}/ReusedFrame.svelte`, test: 'unused.test.ts' },
				...{ uses, reused: false, stages: [], ...more }
			}) as unknown as BuildPart;
		const listed = { existing: {}, registry: { mark: 'reuse-existing', state: 'reuse' } };
		const parts = [made('Card frame', [], listed), made('Progress card', ['Card frame'])];
		const judge = {
			rows,
			hash: await partTesterHash(workspace.root, rows),
			out: join(workspace.root, '.cache/existing'),
			// Hosts whose Chromium needs extra libraries pass them as a fixed judge does.
			...(process.env.LD_LIBRARY_PATH ? { libs: process.env.LD_LIBRARY_PATH } : {})
		};
		const build = { judge, parts } as unknown as TaskBuild;
		const verdict = await judgeExistingFile(workspace.root, build, parts[0]);
		expect(verdict.passed).toBe(true);
		expect(verdict.detail).toMatch(
			/^0 rows seen \| Reused as it is from the shared component list, so judged on its own rows only: the style of e197 .* \| Left to the part that composes it and is judged in full with this page's content \(Progress card\): 4 content rows /
		);
	}, 240_000);
});
