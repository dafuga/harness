import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { readPageDesign } from '../../src/commands/development-tooling/build-command/pageDesignManifest';
import { runHarness } from './cli';
import {
	changeProviders,
	fakeTracker,
	listsBoards,
	listsPaths,
	listsWidths,
	seedApprovedLists
} from './design-change-fixture';
import { approve, changePage, chip, logged, removal } from './design-change-run';
import type { ChangeReceipt } from './design-change-cases.types';
import { reasons as firstReasons, tried } from './design-reference-run';
import type { TemporaryRepo } from './temporary.types';

/** Each artboard holds the chip and every old text; its only changed region is the chip row. */
async function checkBoards(root: string, result: ChangeReceipt) {
	for (const [i, board] of listsBoards.entries()) {
		expect(result.results[i]).toMatchObject({
			artboard: board,
			texts: { kept: 7, total: 7, removed: [] },
			regions: [{ kind: 'added' }]
		});
		expect(result.results[i].regions[0].y).toBeLessThan(200);
		expect(result.results[i].style).toBeGreaterThan(0.9);
		const html = await readFile(join(root, listsPaths[i]), 'utf8');
		expect(html).toContain('Due this week');
		expect(html).toContain('<h2>Errands</h2>');
		// Old | new | changed regions, in the run folder and beside the canvas.
		const picture = 'diff-' + board + '.png';
		expect(result.diffs[i]).toBe('designs/lists/' + picture);
		for (const folder of [result.run, 'designs/lists']) {
			const png = await readFile(join(root, folder, picture));
			expect(png.subarray(1, 4).toString()).toBe('PNG');
			// Three panels side by side, each as wide as the artboard up to 720px.
			expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(3 * Math.min(720, listsWidths[i]));
		}
	}
}

async function drawsOnlyTheChange({ root, git }: TemporaryRepo) {
	const revision = await seedApprovedLists({ root, git });
	const { result, calls } = await changePage(root, ['--change', chip]);
	// Desktop and tablet start at Sonnet, the phone at Haiku; a check failed twice climbs a rung.
	expect(tried(result)).toEqual([
		'desktop sonnet check failed, check failed',
		'desktop opus passed',
		'desktop sonnet check failed, check failed',
		'desktop opus passed',
		'phone haiku check failed, check failed',
		'phone sonnet check failed, check failed',
		'phone opus passed'
	]);
	const reasons = firstReasons(result);
	expect(reasons[0]).toContain('lacks 1 of 7 texts of the approved artboard: "Errands"');
	expect(reasons[2]).toContain('outside the changed regions');
	expect(reasons[4]).toContain('nothing changed');
	expect(reasons[5]).toContain('in the colours of the approved artboard');
	expect(result).toMatchObject({
		mode: 'design',
		operation: 'change',
		status: 'review',
		page: 'HubListsPage',
		canvas: 'lists',
		change: chip,
		base: { revision, approvalItem: 'fixture-item' }
	});
	expect(result.costUsd).toBeCloseTo(0.92);
	expect(result.artboards.map((a: { path: string }) => a.path)).toEqual(listsPaths);
	for (const call of calls)
		expect(call).toMatchObject({ change: chip, old: true, only: true, images: ['image/jpeg'] });
	await checkBoards(root, result);
	const canvas = JSON.parse(await readFile(join(root, 'designs/lists/canvas.json'), 'utf8'));
	expect(canvas.artboards.map((a: { title: string }) => a.title)).toEqual(listsBoards);
	const pending = JSON.parse(await readFile(join(root, 'designs/lists/change.json'), 'utf8'));
	expect(pending).toMatchObject({ page: 'HubListsPage', change: chip, base: { revision } });
	const recording = JSON.parse(await readFile(join(root, result.run, 'recording.json'), 'utf8'));
	// Every answer is recorded: both tries of Sonnet and the one of Opus.
	expect(recording.answers[listsPaths[0]]).toHaveLength(3);
}

async function keepsLineage({ root, git }: TemporaryRepo) {
	const revision = await seedApprovedLists({ root, git });
	const { result } = await changePage(root, ['--change', removal, '--model', 'opus']);
	expect(tried(result)).toEqual([
		'desktop opus passed',
		'desktop opus passed',
		'phone opus passed'
	]);
	// A text the change names in quotes may go; its place is the changed region.
	expect(result.results[0]).toMatchObject({
		texts: { kept: 6, total: 7, removed: ['Archive'] },
		regions: [{ kind: 'removed' }]
	});
	expect(await readFile(join(root, listsPaths[0]), 'utf8')).not.toContain('Archive');
	git('add', 'designs/lists');
	git('commit', '-q', '-m', 'chore: lists without archive');
	const head = git('rev-parse', 'HEAD');
	git('remote', 'add', 'origin', 'https://github.com/acme/atlas.git');
	git('update-ref', 'refs/remotes/origin/change', 'HEAD');
	const artifact = await fakeTracker(root);
	const env = { PATH: join(root, 'fixture-bin') + ':' + process.env.PATH };
	await runHarness(
		['design', 'attach', 'lists', '--item', 'abc123', '--stage', 'design'],
		root,
		true,
		env
	);
	const { links } = JSON.parse(await readFile(artifact, 'utf8'));
	expect(links).toContainEqual({
		label: 'Lists · old | new: ListsDesktop',
		url: `https://github.com/acme/atlas/blob/${head}/designs/lists/diff-ListsDesktop.png`
	});
	const lineage = {
		revision: head,
		approvalItem: 'change-item',
		change: removal,
		previous: [{ revision, approvalItem: 'fixture-item' }]
	};
	expect(await approve(root, head)).toMatchObject(lineage);
	// Saving the same approval again adds no second entry, and the manifest still reads.
	expect((await approve(root, head)).previous).toEqual(lineage.previous);
	expect(await readPageDesign(root, 'HubListsPage')).toMatchObject(lineage);
}

async function refusesOtherInputs({ root, git }: TemporaryRepo) {
	const env = await changeProviders(root);
	const refused = async (args: string[], name = 'HubListsPage') =>
		(await runHarness(['design', 'page', name, ...args], root, false, env)).stderr;
	expect(await refused(['--change', chip])).toContain(
		'No approved design for HubListsPage. Approve a baseline first.'
	);
	await seedApprovedLists({ root, git });
	for (const other of ['--reference', '--style', '--content', '--goal', '--from'])
		expect(await refused(['--change', chip, other, 'refs/Old.png'])).toContain(
			'--change redraws the approved design'
		);
	expect(await refused(['--change', '  '])).toContain('--change needs the change in words');
	expect(await refused(['--change', chip, '--model', 'gemini'])).toContain(
		'--model takes haiku, sonnet or opus'
	);
	const mock = { ...env, HARNESS_BUILD_MOCK: '1' };
	const offline = await runHarness(
		['design', 'page', 'HubListsPage', '--change', chip],
		root,
		false,
		mock
	);
	expect(offline.stderr).toContain('HARNESS_DESIGN_RECORDING');
	expect(await logged(root)).toEqual([]);
}

async function replaysInMockMode({ root, git }: TemporaryRepo) {
	await seedApprovedLists({ root, git });
	const live = await changePage(root, ['--change', chip, '--model', 'opus']);
	const drawn = await readFile(join(root, listsPaths[0]), 'utf8');
	git('checkout', '--', 'designs/lists');
	// A recording holds failures too: after a first answer whose edit finds nothing, the next
	// recorded answer is the same model's second try.
	const recorded = JSON.parse(
		await readFile(join(root, live.result.run, 'recording.json'), 'utf8')
	);
	recorded.answers[listsPaths[0]].unshift({ edits: [{ find: '<nav>none</nav>', replace: '' }] });
	await writeFile(join(root, 'recording.json'), JSON.stringify(recorded));
	const mock = await changePage(root, ['--change', chip], {
		HARNESS_BUILD_MOCK: '1',
		HARNESS_DESIGN_RECORDING: join(root, 'recording.json')
	});
	// The recorded answers are replayed: no provider call is made and nothing is spent.
	expect(mock.calls).toHaveLength(3);
	expect(mock.result).toMatchObject({ operation: 'change', mock: true, costUsd: 0 });
	expect(tried(mock.result)[0]).toBe('desktop sonnet check failed, passed');
	expect(mock.result.attempts[0].reason).toContain('is not in the approved artboard');
	expect(mock.stderr).toContain('MOCK');
	expect(await readFile(join(root, listsPaths[0]), 'utf8')).toBe(drawn);
	expect(mock.result.results[0].regions).toEqual(live.result.results[0].regions);
	const pending = JSON.parse(await readFile(join(root, 'designs/lists/change.json'), 'utf8'));
	expect(pending.mock).toBe(true);
	// A mock drawing never becomes the approved design.
	git('add', 'designs/lists');
	git('commit', '-q', '-m', 'chore: mock lists');
	await expect(approve(root, git('rev-parse', 'HEAD'))).rejects.toThrow(
		'A mock drawing cannot be approved'
	);
}

/** The change-mode cases of the design page suite: title, case and time limit. */
export const changeCases: [string, (repo: TemporaryRepo) => Promise<void>, number][] = [
	[
		'harness design page --change redraws every approved artboard with only the asked change, climbing on each failed check',
		drawsOnlyTheChange,
		240000
	],
	[
		'harness design page --change lets a named text go; approval keeps the lineage and the review gets old|new pictures',
		keepsLineage,
		180000
	],
	[
		'harness design page --change refuses a page with no approved design or other drawing inputs before any model call',
		refusesOtherInputs,
		120000
	],
	[
		'harness design page --change replays a recording in mock mode with no model call; a mock drawing is never approved',
		replaysInMockMode,
		180000
	]
];
