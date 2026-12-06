import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	fillArtboardPlaceholders,
	placeholderTextFault
} from '../../../src/commands/development-tooling/build-command/artboardPlaceholders';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { capture } from '../../../src/commands/development-tooling/build-command/designPlanCapture';
import { readPageDesign } from '../../../src/commands/development-tooling/build-command/pageDesignManifest';
import { withTempRepo } from '../../support/temporary';

const REPO_ROOT = process.cwd();
const PLACEHOLDER_RE = /\{[a-zA-Z][a-zA-Z0-9 _-]{0,40}\}/;

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

/** Elements modeled on HubComputerDetailDialog plan run-0mJzer (with or without template placeholders). */
function computerDetailElements(withPlaceholders: boolean): Elements {
	return [
		{ id: 'e1', parent: '-', tag: 'div', role: 'dialog', label: '', text: '', size: '640x520', rect: { x: 400, y: 200, width: 640, height: 520 }, painted: true, trimmed: false },
		{ id: 'e191', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '640x80', rect: { x: 400, y: 200, width: 640, height: 80 }, painted: false, trimmed: false },
		{ id: 'e192', parent: 'e191', tag: 'h1', role: '', label: '', text: withPlaceholders ? '{computer name}' : 'Laptop', size: '200x28', rect: { x: 426, y: 222, width: 200, height: 28 }, painted: false, trimmed: false },
		{ id: 'e193', parent: 'e191', tag: 'span', role: '', label: '', text: withPlaceholders ? '{status}' : 'Overloaded', size: '90x24', rect: { x: 426, y: 254, width: 90, height: 24 }, painted: true, trimmed: false },
		{ id: 'e197', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '588x140', rect: { x: 426, y: 300, width: 588, height: 140 }, painted: true, trimmed: false },
		{ id: 'e198', parent: 'e197', tag: 'div', role: '', label: '', text: withPlaceholders ? '{reason} · {reason}' : 'High CPU · Low free memory', size: '300x20', rect: { x: 442, y: 314, width: 300, height: 20 }, painted: false, trimmed: false },
		{ id: 'e199', parent: 'e197', tag: 'div', role: '', label: '', text: withPlaceholders ? 'CPU {cpu}% / {cpu target}% · RAM {ram}% / {ram target}% target' : 'CPU 84% / 75% · RAM 89% / 80% target', size: '420x20', rect: { x: 442, y: 344, width: 420, height: 20 }, painted: false, trimmed: false },
		{ id: 'e215', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '588x120', rect: { x: 426, y: 460, width: 588, height: 120 }, painted: true, trimmed: false },
		{ id: 'e217', parent: 'e215', tag: 'div', role: '', label: '', text: '', size: '556x44', rect: { x: 442, y: 500, width: 556, height: 44 }, painted: true, trimmed: false },
		{ id: 'e218', parent: 'e217', tag: 'a', role: '', label: '', text: withPlaceholders ? '{session title}' : 'Review hub layout', size: '180x20', rect: { x: 454, y: 512, width: 180, height: 20 }, painted: false, trimmed: false },
		{ id: 'e219', parent: 'e217', tag: 'span', role: '', label: '', text: withPlaceholders ? 'From {origin}' : 'From Chief of Staff', size: '120x20', rect: { x: 860, y: 512, width: 120, height: 20 }, painted: true, trimmed: false }
	];
}

function buildPlanPayload(
	shas: { board: string; card: string; session: string },
	sharedName: string,
	sharedUsedBy: string[]
) {
	const pictures = [
		{ name: 'HubComputerDetailDialog', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 960, sha256: shas.board },
		{ name: 'Capacity status', file: 'main-0.png', x: 422, y: 296, width: 596, height: 148, sha256: shas.card },
		{ name: sharedName, file: 'shared-0.png', x: 422, y: 296, width: 596, height: 148, sha256: shas.card },
		{ name: 'Session card', file: 'shared-1.png', x: 438, y: 496, width: 564, height: 52, sha256: shas.session }
	];
	const visual: Visual[] = [
		{ name: 'HubComputerDetailDialog', image: 'artboard-0.png', sha256: shas.board, elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: 'Capacity status', image: 'main-0.png', sha256: shas.card, elementIds: ['e197'], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: sharedName, image: 'shared-0.png', sha256: shas.card, elementIds: ['e197'], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: 'Session card', image: 'shared-1.png', sha256: shas.session, elementIds: ['e217'], verdict: 'OK', model: 'code', reason: 'ok' }
	];
	const plan = {
		pictures,
		main: [
			{ name: 'HubComputerDetailDialog', image: 'artboard-0.png' },
			{ name: 'Capacity status', description: 'Shows CPU and RAM pressure reasons.', image: 'main-0.png' }
		],
		shared: [
			{ name: sharedName, image: 'shared-0.png', decision: 'reuse', designMatch: 'CardFrame', usedBy: sharedUsedBy },
			{ name: 'Session card', image: 'shared-1.png', decision: 'reuse', designMatch: 'SessionCard', usedBy: ['Running sessions'] }
		],
		data: [],
		generation: {
			steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }],
			costUsd: 0
		}
	};
	return { plan, visual };
}

async function writeComputerDetailRun(
	root: string,
	name: string,
	opts: { withPlaceholders: boolean; sharedName?: string; sharedUsedBy?: string[] }
) {
	const run = join(root, name);
	await mkdir(run, { recursive: true });
	const boardPng = tinyPng(1440, 960);
	const cardPng = tinyPng(596, 148);
	const sessionPng = tinyPng(564, 52);
	await writeFile(join(run, 'artboard-0.png'), boardPng);
	await writeFile(join(run, 'main-0.png'), cardPng);
	await writeFile(join(run, 'shared-0.png'), cardPng);
	await writeFile(join(run, 'shared-1.png'), sessionPng);
	await writeFile(join(run, 'elements.json'), JSON.stringify(computerDetailElements(opts.withPlaceholders)));
	const htmlBody = opts.withPlaceholders
		? '<h1>{computer name}</h1><span>{status}</span><div>{reason} · {reason}</div>'
		: '<h1>Laptop</h1><span>Overloaded</span><div>High CPU · Low free memory</div>';
	await writeFile(join(run, 'artboard-0.html'), `<!doctype html><html><body>${htmlBody}</body></html>`);
	const tableText = ['Non-visual modules', '/artboard-0.png)', '/main-0.png)', '/shared-0.png)', '/shared-1.png)'].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const shas = { board: sha(boardPng), card: sha(cardPng), session: sha(sessionPng) };
	const { plan, visual } = buildPlanPayload(
		shas,
		opts.sharedName ?? 'Card frame',
		opts.sharedUsedBy ?? ['Capacity status', 'Resource usage', 'Running sessions']
	);
	return { run, plan, tableText, visual };
}

describe('8tyghg: plan artboard placeholder guard and sample data rendering (run-0mJzer)', () => {
	test('plan self-check fails when artboard/crops contain {word} template placeholders', () =>
		withTempRepo(async ({ root }) => {
			const ctx = await writeComputerDetailRun(root, 'run-0mJzer-placeholders', { withPlaceholders: true });
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(
				/placeholder/i
			);
		}));

	test('plan self-check allows sample data and keeps Card frame wrapper distinct from non-wrapper duplicates (#1194)', () =>
		withTempRepo(async ({ root }) => {
			const clean = await writeComputerDetailRun(root, 'run-0mJzer-clean', { withPlaceholders: false });
			const res = await checkDesignPlan(clean.run, clean.plan, clean.tableText, clean.visual);
			expect(res.passed).toBe(true);

			const nonWrapperDup = await writeComputerDetailRun(root, 'run-0mJzer-dup', {
				withPlaceholders: false,
				sharedName: 'Card frame',
				sharedUsedBy: ['HubComputerDetailDialog']
			});
			await expect(
				checkDesignPlan(nonWrapperDup.run, nonWrapperDup.plan, nonWrapperDup.tableText, nonWrapperDup.visual)
			).rejects.toThrow(/duplicates shared/i);
		}));

	test('fillArtboardPlaceholders handles visible label attributes, preserves CSS, and avoids plural numeric false positives', () => {
		const html = '<style>.a{color:red}</style><input aria-label="{computer name}" placeholder="Search {item}s"><p>{item}s in {count} s</p>';
		const filled = fillArtboardPlaceholders(html);
		expect(filled).toContain('.a{color:red}');
		expect(filled).toContain('aria-label="Laptop"');
		expect(filled).toContain('placeholder="Search Sample items"');
		expect(filled).toContain('<p>Sample items in 2 s</p>');
		expect(placeholderTextFault([], filled)).toBeUndefined();
	});

	test('capture replaces {word} placeholders in HubComputerDetailDialog artboards with sample values', () =>
		withTempRepo(async ({ root }) => {
			const design = await readPageDesign(REPO_ROOT, 'HubComputerDetailDialog');
			const run = join(root, 'capture-hub-computer-detail');
			await mkdir(run, { recursive: true });
			const boards = await inspectPlanBoard(REPO_ROOT, '<html></html>', (page) =>
				capture(page, design, 'artboards', { run, pageHeaders: [] })
			);
			expect(boards.length).toBeGreaterThanOrEqual(1);
			for (const board of boards) {
				const texts = board.elements.map((e) => `${e.text} ${e.label}`.trim()).filter(Boolean);
				const offending = texts.filter((t) => PLACEHOLDER_RE.test(t));
				expect(offending).toEqual([]);
			}
		}), 60000);
});
