import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';
import {
	fakeTracker,
	listsBoards,
	listsPaths,
	listsWidths,
	seedApprovedLists
} from './design-change-fixture';
import { approve, changePage, removal } from './design-change-run';
import { tried } from './design-reference-run';
import type { TemporaryRepo } from './temporary.types';

export const repaint = 'Paint the cards in the paper colour';

/**
 * A change that adds and removes no part is found by its pixels: the one changed region is the
 * box around every pixel that differs, here both cards from the first's top to the second's end.
 */
async function findsRestyleByPixels({ root, git }: TemporaryRepo) {
	await seedApprovedLists({ root, git });
	const { result } = await changePage(root, ['--change', repaint, '--model', 'opus']);
	expect(tried(result)).toEqual([
		'desktop opus passed',
		'desktop opus passed',
		'phone opus passed'
	]);
	for (const [i, board] of listsBoards.entries()) {
		expect(result.results[i]).toMatchObject({
			artboard: board,
			texts: { kept: 7, total: 7, removed: [] },
			regions: [{ kind: 'restyled', x: 24, width: listsWidths[i] - 48, height: 352 }]
		});
		expect(result.results[i].regions).toHaveLength(1);
		expect(result.results[i].style).toBeGreaterThan(0.9);
		expect(await readFile(join(root, listsPaths[i]), 'utf8')).toContain(
			'background:var(--paper)}</style>'
		);
	}
}

/** The links the tracker artifact of the committed Lists canvas carries. */
async function attachedLinks(root: string, git: TemporaryRepo['git']) {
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
	const { links } = JSON.parse(await readFile(artifact, 'utf8')) as {
		links: { label: string }[];
	};
	return links.map((link) => link.label);
}

/**
 * A change run leaves change.json and its old | new pictures beside the canvas. When the artboards
 * are then drawn again another way, that record is of a drawing no longer there: the review shows
 * no old | new picture and the approval records no change.
 */
async function forgetsReplacedChange({ root, git }: TemporaryRepo) {
	const revision = await seedApprovedLists({ root, git });
	await changePage(root, ['--change', removal, '--model', 'opus']);
	for (const path of listsPaths) {
		const approved = git('show', revision + ':' + path);
		await writeFile(join(root, path), approved.replace('<h1>Lists</h1>', '<h1>All lists</h1>'));
	}
	git('add', 'designs/lists');
	git('commit', '-q', '-m', 'chore: lists drawn again');
	const pending = JSON.parse(await readFile(join(root, 'designs/lists/change.json'), 'utf8'));
	expect(pending.change).toBe(removal);
	expect((await attachedLinks(root, git)).filter((label) => label.includes('old | new'))).toEqual(
		[]
	);
	const saved = await approve(root, git('rev-parse', 'HEAD'));
	expect(saved).toMatchObject({ previous: [{ revision, approvalItem: 'fixture-item' }] });
	expect(saved).not.toHaveProperty('change');
}

/** More change-mode cases of the design page suite: title, case and time limit. */
export const changeEdgeCases: [string, (repo: TemporaryRepo) => Promise<void>, number][] = [
	[
		'harness design page --change finds a change that adds and removes no part by its pixels',
		findsRestyleByPixels,
		180000
	],
	[
		'harness design page --change is forgotten by review and approval once its artboards are drawn again',
		forgetsReplacedChange,
		180000
	]
];
