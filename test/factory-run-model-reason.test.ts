import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Command } from 'commander';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { registerFactoryRun } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const okOutside = async (family: string) =>
	family === 'tracker' ? { content: 'it-42' } : { commit: 'abc123' };

describe('--model-reason and HARNESS_MODEL_REASON receipt tracking', () => {
	it('registers --model-reason on run-factory command', () => {
		const cmd = new Command('build');
		registerFactoryRun(cmd);
		const runCmd = cmd.commands.find((c) => c.name() === 'run-factory');
		expect(runCmd?.options.some((o) => o.long === '--model-reason')).toBe(true);
	});

	it('refuses a non-Ember model for live UIBuildFactory without --model-reason or HARNESS_MODEL_REASON', async () => {
		const root = repos.make('ui-reason-refuse-');
		await expect(
			runFactory('UIBuildFactory', {
				root,
				outDir: 'out',
				model: 'gemini-4-hydrogen:medium',
				env: {}
			})
		).rejects.toThrow(/requires --model-reason/i);
	});

	it('records model, modelReason, and modelHistory from --model-reason and HARNESS_MODEL_REASON', async () => {
		const root = repos.make('relay-reason-');
		writeRelayFactory(root);

		const rFlag = await runFactory('Relay', {
			root,
			flow: 'main',
			outDir: 'out-flag',
			inputs: { goal: 'Note', trackerItem: 'it-1' },
			model: 'gemini-4-hydrogen:medium',
			modelReason: 'Ember 503',
			env: {},
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async () => ({ model: 'gemini-4-hydrogen-medium', costUsd: 0, data: { draft: 'ok' } })
		});
		expect(rFlag.status).toBe('passed');
		expect(rFlag.model).toBe('gemini-4-hydrogen:medium');
		expect(rFlag.modelReason).toBe('Ember 503');
		expect(rFlag.modelHistory).toEqual([{ model: 'gemini-4-hydrogen:medium', reason: 'Ember 503' }]);

		const rEnv = await runFactory('Relay', {
			root,
			flow: 'main',
			outDir: 'out-env',
			inputs: { goal: 'Note', trackerItem: 'it-2' },
			model: 'gemini-4-hydrogen:medium',
			env: { HARNESS_MODEL_REASON: 'Ember 503 via env' },
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async () => ({ model: 'gemini-4-hydrogen-medium', costUsd: 0, data: { draft: 'ok' } })
		});
		expect(rEnv.model).toBe('gemini-4-hydrogen:medium');
		expect(rEnv.modelReason).toBe('Ember 503 via env');
		expect(rEnv.modelHistory).toEqual([{ model: 'gemini-4-hydrogen:medium', reason: 'Ember 503 via env' }]);
	});

	it('preserves earlier runs models and reasons across --resume without modifying the original receipt', async () => {
		const root = repos.make('relay-resume-reason-');
		writeRelayFactory(root);

		// Run 1: Ember stops on E_MODEL_LIMIT -> writes resume-state.json + original run-receipt.json
		const r1 = await runFactory('Relay', {
			root,
			flow: 'main',
			outDir: 'out-resume',
			inputs: { goal: 'Note', trackerItem: 'it-3' },
			model: 'muse-ember-1.1:medium',
			env: {},
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async () => {
				throw Object.assign(new Error('limit'), { code: 'E_MODEL_LIMIT' });
			}
		});
		expect(r1.status).toBe('failed');
		expect(r1.model).toBe('muse-ember-1.1:medium');
		expect(r1.modelHistory).toEqual([{ model: 'muse-ember-1.1:medium' }]);
		const origReceiptText = readFileSync(join(root, 'out-resume', 'run-receipt.json'), 'utf8');

		// Run 2: Resumed on Hydrogen with reason "Ember 503" -> keeps Run 1 + Run 2 in modelHistory
		const r2 = await runFactory('Relay', {
			root,
			flow: 'main',
			outDir: 'out-resume',
			resume: true,
			inputs: { goal: 'Note', trackerItem: 'it-3' },
			model: 'gemini-4-hydrogen:medium',
			modelReason: 'Ember 503',
			env: {},
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async () => ({ model: 'gemini-4-hydrogen-medium', costUsd: 0, data: { draft: 'resumed ok' } })
		});
		expect(r2.status).toBe('passed');
		expect(r2.model).toBe('gemini-4-hydrogen:medium');
		expect(r2.modelReason).toBe('Ember 503');
		expect(r2.modelHistory).toEqual([
			{ model: 'muse-ember-1.1:medium' },
			{ model: 'gemini-4-hydrogen:medium', reason: 'Ember 503', resumed: true }
		]);
		// Original receipt is untouched
		expect(readFileSync(join(root, 'out-resume', 'run-receipt.json'), 'utf8')).toBe(origReceiptText);
	});
});
