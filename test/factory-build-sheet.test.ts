import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { buildFactoryBuildSheetHtml } from '../src/commands/development-tooling/factory-command/factoryBuildSheet';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const approved = (prefix: string) => approvedPlanRepo(repos.make(prefix));
const count = (html: string, needle: string) => html.split(needle).length - 1;

it('writes a build sheet pairing every plan tile with its built part', async () => {
	const root = await approved('factory-build-sheet-');
	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect(receipt.sheet.desktopPng).toBeNull();
	const html = readFileSync(receipt.sheet.htmlPath, 'utf8');
	const parts = readDoorLockPlan(root).parts;
	expect(html).toContain('<h1>Build: DoorLock</h1>');
	expect(html).toContain(`MOCK · complete · ${parts.length}/${parts.length} parts passed · $0.00`);
	expect(count(html, 'class="tile step ')).toBe(parts.length);
	expect(count(html, 'class="tile built passed"')).toBe(parts.length);
	for (const part of parts) {
		const plan = html.indexOf(`data-step="${part.stepId}"`);
		const built = html.indexOf(`data-built="${part.stepId}"`);
		expect(plan).toBeGreaterThan(-1);
		expect(built).toBeGreaterThan(plan);
		expect(html.slice(built)).toContain(
			`${part.judgeRows.length}/${part.judgeRows.length}</b> test rows`
		);
	}
});

it('marks parts a --parts run did not reach as not built', async () => {
	const root = await approved('factory-build-sheet-partial-');
	const receipt = await runFactoryBuild('DoorLock', { root, mock: true, parts: 1 });
	const html = readFileSync(receipt.sheet.htmlPath, 'utf8');
	expect(html).toContain('MOCK · partial · 1/');
	expect(count(html, 'class="tile built passed"')).toBe(1);
	expect(count(html, 'class="tile built none"')).toBe(receipt.waves.flat().length - 1);
});

it('shows a failed part with its passing rows, attempts, cost and failed lane', async () => {
	const root = await approved('factory-build-sheet-failed-');
	const [first] = readDoorLockPlan(root).parts;
	const html = buildFactoryBuildSheetHtml('DoorLock', [first], {
		mode: 'LIVE',
		status: 'failed',
		costUsd: 0.1234,
		paidCalls: 2,
		steps: [
			{
				stepId: first.stepId,
				status: 'failed',
				attempts: 2,
				costUsd: 0.1234,
				failedLane: 'failure',
				verdicts: [{ rowId: 'r1', lane: 'call', passed: true, reason: '' }]
			} as never
		]
	});
	expect(html).toContain('LIVE · failed · 0/1 parts passed · $0.12 · 2 paid calls');
	expect(html).toContain('class="tile built failed"');
	expect(html).toContain(`<b>1/${first.judgeRows.length}</b> test rows`);
	expect(html).toContain('2 attempts · $0.12');
	expect(html).toContain('Failed lane: failure');
});

it('explains subscription calls without labelling them paid calls', () => {
	const html = buildFactoryBuildSheetHtml('ReadTasks', [], {
		mode: 'LIVE',
		status: 'complete',
		steps: [],
		costUsd: 0,
		paidCalls: 2,
		model: 'gemini-4-hydrogen'
	});
	expect(html).toContain('2 subscription calls');
	expect(html).not.toContain('paid calls');
	expect(html).toContain('no per-call charge reported');
});
