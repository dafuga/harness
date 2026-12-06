import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import {
	mergeControlVariants,
	unmappedControlNeeds
} from '../../../src/commands/development-tooling/build-command/controlVariants';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { PlanSections, Review } from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

/** HubAgentsDialog (run-9BTFBf): SessionCard (selected row e203) vs Agent roster button (normal row e211). */
const rosterElements: Elements = [
	{ id: 'e200', parent: '-', tag: 'div', role: '', label: '', text: '', size: '360x765', rect: { x: 161, y: 130, width: 360, height: 765 }, painted: true, trimmed: false },
	{ id: 'e201', parent: 'e200', tag: 'div', role: '', label: '', text: '', size: '339x100', rect: { x: 171, y: 165, width: 339, height: 100 }, painted: false, trimmed: false },
	{ id: 'e203', parent: 'e201', tag: 'button', role: '', label: '', text: '', size: '339x87', rect: { x: 171, y: 171, width: 339, height: 87 }, painted: true, style: 'bg:rgb(224, 230, 239);fg:rgb(13, 26, 38);border:none', trimmed: false },
	{ id: 'e204', parent: 'e203', tag: 'span', role: '', label: '', text: 'Chief of Staff', size: '120x18', rect: { x: 185, y: 184, width: 120, height: 18 }, painted: false, trimmed: false },
	{ id: 'e206', parent: 'e203', tag: 'span', role: '', label: '', text: 'Needs you', size: '70x18', rect: { x: 420, y: 184, width: 70, height: 18 }, painted: true, style: 'bg:#f6e7b4', trimmed: false },
	{ id: 'e209', parent: 'e200', tag: 'div', role: '', label: '', text: '', size: '339x100', rect: { x: 171, y: 288, width: 339, height: 100 }, painted: false, trimmed: false },
	{ id: 'e211', parent: 'e209', tag: 'button', role: '', label: '', text: '', size: '339x88', rect: { x: 171, y: 294, width: 339, height: 88 }, painted: false, style: '', trimmed: false },
	{ id: 'e212', parent: 'e211', tag: 'div', role: '', label: '', text: 'Release bot', size: '120x18', rect: { x: 185, y: 306, width: 120, height: 18 }, painted: false, trimmed: false }
];

function makeRosterPlan(): { stages: PlanSections; review: Review } {
	const stages: PlanSections = {
		main: { sections: [{ name: 'Agent roster', description: 'Left roster column.' }] },
		shared: {
			components: [
				{ name: 'SessionCard', description: 'Selected agent row.', usedBy: ['Agent roster'], decision: 'reuse', library: 'SessionCard' },
				{ name: 'Agent roster button', description: 'Normal agent row.', usedBy: ['Agent roster'], decision: 'reuse', library: 'TextButton' }
			]
		}
	};
	const bytes = Buffer.alloc(0);
	const vis = { verdict: 'OK', model: 'code', reason: 'ok', separate: false, problem: 'none' as const, priorFailures: [], retries: [] };
	const review: Review = {
		pictures: [
			{ name: 'HubAgentsDialog', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 960, sha256: 'b', bytes },
			{ name: 'Agent roster', file: 'main-0.png', x: 161, y: 130, width: 360, height: 765, sha256: 'm0', bytes },
			{ name: 'SessionCard', file: 'shared-1.png', x: 167, y: 167, width: 347, height: 95, sha256: 's1', bytes },
			{ name: 'Agent roster button', file: 'shared-9.png', x: 167, y: 290, width: 347, height: 96, sha256: 's9', bytes }
		],
		visual: [
			{ name: 'HubAgentsDialog', image: 'artboard-0.png', sha256: 'b', elementIds: [], ...vis },
			{ name: 'Agent roster', image: 'main-0.png', sha256: 'm0', elementIds: ['e200'], ...vis },
			{ name: 'SessionCard', image: 'shared-1.png', sha256: 's1', elementIds: ['e203'], ...vis },
			{ name: 'Agent roster button', image: 'shared-9.png', sha256: 's9', elementIds: ['e211'], ...vis }
		]
	};
	return { stages, review };
}

describe('ej7yym HubAgentsDialog (run-9BTFBf): row state variants (selected vs normal)', () => {
	test('merges SessionCard (selected) and Agent roster button (normal) into one part and skips unmapped duplicate', () => {
		const { stages, review } = makeRosterPlan();
		const dropped = mergeControlVariants(rosterElements, stages, review);
		expect(dropped).toContain('shared-9.png');
		expect(stages.shared.components.map((c) => c.name)).toEqual(['SessionCard']);
		expect(stages.shared.components[0].styleVariants?.length).toBe(1);

		const missing = unmappedControlNeeds(rosterElements, stages, review, { pageName: 'HubAgentsDialog' });
		expect(missing).toEqual([]);
	});

	test('checkDesignPlan rejects separate shared parts for the same row in selected vs normal states', () =>
		withTempRepo(async ({ root }) => {
			const run = join(root, 'run-state-variant');
			await mkdir(run, { recursive: true });
			const board = tinyPng(1440, 960);
			const s1 = tinyPng(347, 95);
			const s9 = tinyPng(347, 96);
			await writeFile(join(run, 'artboard-0.png'), board);
			await writeFile(join(run, 'shared-1.png'), s1);
			await writeFile(join(run, 'shared-9.png'), s9);
			await writeFile(join(run, 'elements.json'), JSON.stringify(rosterElements));
			const tableText = ['Non-visual modules', '/artboard-0.png)', '/shared-1.png)', '/shared-9.png)'].join('\n');
			await writeFile(join(run, 'plan.txt'), tableText + '\n');
			const visual: Visual[] = [
				{ name: 'HubAgentsDialog', image: 'artboard-0.png', sha256: sha(board), elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
				{ name: 'SessionCard', image: 'shared-1.png', sha256: sha(s1), elementIds: ['e203'], verdict: 'OK', model: 'code', reason: 'ok' },
				{ name: 'Agent roster button', image: 'shared-9.png', sha256: sha(s9), elementIds: ['e211'], verdict: 'OK', model: 'code', reason: 'ok' }
			];
			const plan = {
				pictures: [
					{ name: 'HubAgentsDialog', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 960, sha256: sha(board) },
					{ name: 'SessionCard', file: 'shared-1.png', x: 167, y: 167, width: 347, height: 95, sha256: sha(s1) },
					{ name: 'Agent roster button', file: 'shared-9.png', x: 167, y: 290, width: 347, height: 96, sha256: sha(s9) }
				],
				main: [{ name: 'HubAgentsDialog', image: 'artboard-0.png' }],
				shared: [
					{ name: 'SessionCard', image: 'shared-1.png', decision: 'reuse', designMatch: 'SessionCard', usedBy: ['Agent roster'] },
					{ name: 'Agent roster button', image: 'shared-9.png', decision: 'reuse', designMatch: 'TextButton', usedBy: ['Agent roster'] }
				],
				data: [],
				generation: { steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }], costUsd: 0 }
			};
			await expect(checkDesignPlan(run, plan, tableText, visual)).rejects.toThrow(/state/i);
		}));
});
