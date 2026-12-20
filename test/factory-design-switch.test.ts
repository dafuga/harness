import { expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRunStep } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import { factorySharedInputs } from '../src/commands/development-tooling/factory-command/factorySharedInputs';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import { Command } from 'commander';
import { registerFactoryDesign } from '../src/commands/planning-collaboration/design-command/registerFactoryDesign';
import { runDesignViaFactory } from '../src/commands/planning-collaboration/design-command/factoryDesignViaFactory';

test('design factory rejects the retired legacy switch', () => {
	const design = new Command('design').exitOverride().configureOutput({ writeErr: () => {} });
	registerFactoryDesign(design);
	expect(() => design.parse(['factory', 'DoorLock', '--legacy'], { from: 'user' })).toThrow(
		/unknown option/
	);
});

test('runDesignViaFactory runs DesignFactory in mock mode with zero paid calls', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-design-switch-'));
	try {
		execFileSync('git', ['init', '-q'], { cwd: dir });
		execFileSync('git', ['config', 'user.name', 'Harness Test'], { cwd: dir });
		execFileSync('git', ['config', 'user.email', 'test@harness.invalid'], { cwd: dir });
		const receipt = await runDesignViaFactory('NeedsYouCard', {
			root: dir,
			mock: true,
			item: '7vekt3',
			model: 'claude-haiku-5-5:max',
			skipPngRender: true,
			goal: [
				'Name: NeedsYouCard',
				'Purpose: Render and validate the Hub Needs-You card.',
				'Inputs: tracker flag item and choices.',
				'Steps: load payload, render variants, write receipt.',
				'Guards: zero paid calls in mock mode.'
			].join('\n')
		});
		expect(receipt.mode).toBe('MOCK');
		expect(receipt.name).toBe('NeedsYouCard');
		expect(receipt.paidCalls).toBe(0);
		expect(receipt.costUsd).toBe(0);
		expect(receipt.selfCheck.spec?.name).toBe('NeedsYouCard');
		expect(receipt.selfCheck.spec?.steps.length).toBeGreaterThan(0);
		expect(receipt.model).toBe('claude-haiku-5-5');
		expect(receipt.effort).toBe('max');
		expect(receipt.ask.notifier).toBe('fake');
		expect(readFileSync(join(dir, receipt.sheetHtmlPath), 'utf8')).toContain('NeedsYouCard');
		const stored = execFileSync('git', ['show', receipt.ask.commit + ':' + receipt.factoryPath], {
			cwd: dir,
			encoding: 'utf8'
		});
		expect(JSON.parse(stored)).toEqual(receipt.selfCheck.spec);
		await checkProjectReplay(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('DesignFactory validates the Haiku draft inside the structured reply envelope', async () => {
	const { fn: executeDrawFactory } = await loadRunStep(
		join(process.cwd(), 'output', 'built-factories', 'DesignFactory', 'steps'),
		{ id: 'draw-factory' }
	);
	const draft = loadDoorLockFixture();
	const writes: string[] = [];
	const run = (reply: Record<string, unknown>) =>
		executeDrawFactory(
			{ ...factorySharedInputs(), 'checked-brief': 'Draw DoorLock.' },
			{
				model: async () => reply,
				fs: async (_action: string, request: { content: string }) => {
					writes.push(request.content);
				}
			}
		);
	await expect(run({ 'factory.json': { 'factory.json': draft } })).resolves.toEqual({
		'factory.json': draft
	});
	await expect(run({ 'factory.json': draft })).resolves.toEqual({ 'factory.json': draft });
	await expect(run({ 'factory.json': { 'factory.json': { name: 'DoorLock' } } })).rejects.toThrow(
		'missing required field'
	);
	expect(writes.map((json) => JSON.parse(json))).toEqual([draft, draft]);
});

async function checkProjectReplay(dir: string) {
	const fixtures = join(dir, 'test/support/factories');
	mkdirSync(fixtures, { recursive: true });
	const replay = { ...loadDoorLockFixture(), name: 'OfficeLock' };
	writeFileSync(join(fixtures, 'OfficeLock.factory.json'), JSON.stringify(replay));
	const office = await runDesignViaFactory('OfficeLock', {
		root: dir,
		mock: true,
		skipPngRender: true,
		item: '7vekt3',
		goal: [
			'OfficeLock',
			'Reuse the saved replay',
			'Read the supplied PIN',
			'Refuse bad attempts',
			'No real actions'
		].join('\n')
	});
	expect(office.selfCheck.spec?.steps.map((step) => step.id)).toEqual(
		replay.steps.map((step) => step.id)
	);
	expect(office.paidCalls).toBe(0);
}
