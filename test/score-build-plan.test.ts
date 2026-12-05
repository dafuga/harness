import { scoreBuildPlan } from '../scripts/score-build-plan';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { report } from '../scripts/score-build-plan/report';
import { closestCrops, comparePlans, cropOverlap } from '../scripts/score-build-plan/compare';
import { scoreSelections, stageRows } from '../scripts/score-build-plan/stages';
import { readGenerated, readReference } from '../scripts/score-build-plan/inputs';

const box = { x: 10.5, y: 0, width: 20, height: 10 };
const board = { artboard: 'designs/demo.html', artboardBlob: 'blob' };
const manifests = { ...board, crops: { 'part.png': { rect: box } } };
function part(id: string, title: string, visualCallers: string[] = []) {
	return {
		id,
		title,
		visible: true,
		image: 'part.png',
		status: 'new',
		builder: 'Haiku',
		visualCallers
	};
}
const page = {
	mode: 'plan',
	target: 'page',
	name: 'Demo',
	sourceRevision: 'base',
	buildRevision: 'ref',
	artboard: board.artboard,
	modules: [
		{ ...part('page', 'Demo'), status: 'existing' },
		{ ...part('frame', 'Card frame', ['page']), ownership: 'shared' },
		{ ...part('offscreen', 'Elsewhere'), visible: false }
	],
	dataModules: [
		{
			id: 'store',
			name: 'Store',
			status: 'reuse',
			description: 'Stores entries',
			usedBy: ['Card frame']
		}
	]
};
const run = {
	result: { ...page, generation: board },
	crops: ['page', 'frame'].map((id) => ({ id, image: 'part.png', element: box }))
};

it('reads both formats and preserves fractional CSS pixels and visible-only scope', () => {
	const score = comparePlans(readReference(page, manifests), readGenerated(run));
	expect(score.parts.map(({ id, iou }) => [id, iou])).toEqual([
		['page', 1],
		['frame', 1]
	]);
	expect(score.uses).toEqual({ found: 1, missed: [], extra: [] });
	expect(score.dataUses.found).toBe(1);
});

it('reports reversed edges, extras, absent parts and data independently', () => {
	const generated = readGenerated(run);
	const root = generated.parts[0];
	root.usedBy = ['extra'];
	generated.parts.splice(1, 1, { ...root, id: 'extra', name: 'Extra', usedBy: [] });
	generated.data[0] = { ...generated.data[0], id: 'other', usedBy: ['Extra'] };
	const score = comparePlans(readReference(page, manifests), generated);
	expect(score.parts.map(({ id, reference, generated }) => [id, !!reference, !!generated])).toEqual(
		[
			['page', true, true],
			['frame', true, false],
			['extra', false, true]
		]
	);
	expect(score.uses).toEqual({
		found: 0,
		missed: [{ caller: 'page', used: 'frame' }],
		extra: [{ caller: 'extra', used: 'page' }]
	});
	expect(score.dataUses.extra).toEqual([{ caller: 'extra', used: 'other' }]);
	expect(score.data.map((p) => p.id)).toEqual(['store', 'other']);
});

it('matches an unambiguous new part across IDs and remaps both kinds of edge', () => {
	const generated = readGenerated(run);
	generated.parts[1].id = 'proposed-card';
	const score = comparePlans(readReference(page, manifests), generated);
	expect(score.parts[1].generated?.id).toBe('proposed-card');
	expect(score.dataUses.found).toBe(1);
	expect(score.uses.found).toBe(1);
	generated.parts.push({ ...generated.parts[1], id: 'other-card' });
	expect(
		comparePlans(readReference(page, manifests), generated).parts[1].generated
	).toBeUndefined();
});

it('distinguishes disjoint, partially overlapping, absent and incomparable crops', () => {
	expect(cropOverlap(box, { ...box, x: 30.5 })).toBe(0);
	expect(cropOverlap(box, { ...box, width: 10 })).toBe(0.5);
	expect(cropOverlap(box, { ...box, x: 20.5 })).toBeCloseTo(1 / 3);
	const reference = readReference(page, manifests);
	expect(
		comparePlans(reference, readGenerated({ ...run, crops: [] })).parts[0].iou
	).toBeUndefined();
	const wrongBoard = { ...readGenerated(run), artboardBlob: 'other' };
	expect(comparePlans(reference, wrongBoard).parts[0].iou).toBeUndefined();
});

it('rejects wrong targets, mismatched manifests and duplicate identities', () => {
	const ref = readReference(page, manifests);
	expect(() => comparePlans(ref, { ...readGenerated(run), target: 'other' })).toThrow('target');
	expect(() => readReference(page, { ...manifests, artboard: 'other' })).toThrow('artboard');
	expect(() => readGenerated({ ...run, crops: [...run.crops, run.crops[0]] })).toThrow('Duplicate');
	expect(() => readGenerated(page)).toThrow();
	expect(() => readReference(run.result, manifests)).toThrow();
});

it('prints a readable comparison from the normal CLI with provenance and changed classifications', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'score-build-plan-'));
	try {
		const modules = [
			page.modules[0],
			{ ...page.modules[1], status: 'existing', builder: null, ownership: 'page-specific' }
		];
		const inputs = [page, manifests, { ...run, result: { ...run.result, modules } }];
		const paths = ['ref.json', 'crops.json', 'run.json'].map((f) => join(dir, f));
		await Promise.all(paths.map((path, i) => writeFile(path, JSON.stringify(inputs[i]))));
		const output = execFileSync(
			'bun',
			[
				'scripts/score-build-plan.ts',
				'--reference',
				paths[0],
				'--reference-crops',
				paths[1],
				'--generated',
				paths[2]
			],
			{ encoding: 'utf8' }
		);
		expect(output).toContain('| Visual parts | 2 | 0 | 0 |');
		expect(output).toContain('shared → page-specific | build → reuse | 1.000');
		expect(output).toContain('| Build status agrees | 1/2 |');
		expect(output).toMatch(/Generator run \| [0-9a-f]{64}/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

it('keeps tied spatial candidates out of identity counts', () => {
	const ref = readReference(page, manifests);
	const gen = readGenerated(run);
	gen.parts = gen.parts.map((p, i) => ({ ...p, id: 'unmatched-' + i, name: 'Other ' + i }));
	expect(closestCrops(ref.parts[0], gen.parts).map((p) => p.iou)).toEqual([1, 1]);
	expect(comparePlans(ref, gen).parts.filter((p) => p.generated && p.reference)).toHaveLength(0);
});

it('scores each step separately and counts an ownership error in both affected scopes', () => {
	const reference = readReference(page, manifests);
	const generated = readGenerated(run);
	generated.data[0].status = 'adapt';
	generated.parts[1].ownership = 'page-specific';
	expect(stageRows(comparePlans(reference, generated))).toEqual([
		['1. Data', '1', '0', '0', '0/1'],
		['2. Main', '1', '0', '1', '1/1'],
		['3. Shared', '0', '1', '0', '—']
	]);
});

it('scores model selections before the renderer fills in dependencies', () => {
	const score = comparePlans(readReference(page, manifests), readGenerated(run));
	expect(scoreSelections(score, 'data', [{ id: 'wrong', status: 'reuse' }])).toEqual({
		found: 0,
		missed: ['store'],
		extra: ['wrong'],
		agree: 0
	});
	expect(scoreSelections(score, 'shared', [{ id: 'frame', status: 'reuse' }])).toEqual({
		found: 1,
		missed: [],
		extra: [],
		agree: 0
	});
});

it('attributes the accepted proposal by step and keeps every retry cost', () => {
	const ref = readReference(page, manifests);
	expect(report(ref, readGenerated(run))).not.toContain('Model selections by call');
	const meter = { model: 'test-model', effort: 'low', minutes: 0.5, costUsd: 0.03 };
	const steps = [
		['data', 1],
		['data', 2],
		['main', 1],
		['shared', 1]
	].map(([stage, attempt]) => ({ ...meter, stage, attempt }));
	const result = { ...run.result, generation: { ...board, steps } };
	const proposal = {
		data: [],
		parts: [
			{ name: 'Demo', status: 'adapt', role: 'page' },
			{ name: 'Card frame', status: 'reuse', role: 'shared' }
		]
	};
	const text = report(ref, readGenerated({ ...run, result, proposal }));
	expect(text).toContain('| data | 1 | test-model low | 0.500 | 0.030000 | retried | — |');
	expect(text).toContain(
		'| data | 2 | test-model low | 0.500 | 0.030000 | accepted | 0 | 1 | 0 | — |'
	);
	expect(text).toContain(
		'| shared | 1 | test-model low | 0.500 | 0.030000 | accepted | 1 | 0 | 0 | 0/1 |'
	);
	expect(text).toContain('| data #2 | missed | store |');
});

it('requires the scorer input paths', async () => {
	await expect(scoreBuildPlan([])).rejects.toThrow('--reference');
});
