import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { runCaptureStatesCli } from '../scripts/contract-capture-states';
import { captureContractStates } from '../scripts/contract-tester/captureStates';
import { extractStatesFromSpec } from '../scripts/contract-tester/captureStateSpecs';
import { createTempDirectorySync } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('plain-code state capture mounts every contract-listed state in light and dark themes', async () => {
	const workDir = createTempDirectorySync('efbk7s-capture-');
	const outDir = join(workDir, 'shots');
	const contractFile = join(workDir, 'select-contract.json');
	try {
		const listedStates = ['default', 'disabled', 'compact', 'expanded'];
		writeFileSync(
			contractFile,
			JSON.stringify({
				module: 'reports.component.select',
				instructions:
					'Locked contract:\n' +
					JSON.stringify({
						states: listedStates,
						exampleTests: []
					})
			}),
			'utf8'
		);

		const summaries = await captureContractStates(root, contractFile, outDir);
		expect(summaries).toHaveLength(1);
		expect(summaries[0].unitId).toBe('reports.component.select');
		expect(summaries[0].listedStates).toEqual(listedStates);
		expect(summaries[0].themes).toEqual(['light', 'dark']);
		expect(summaries[0].failed).toEqual([]);
		expect(summaries[0].captured).toHaveLength(listedStates.length * 2);

		for (const state of listedStates) {
			for (const theme of ['light', 'dark'] as const) {
				const shot = summaries[0].captured.find((s) => s.state === state && s.theme === theme);
				expect(shot).toBeDefined();
				expect(existsSync(shot!.path)).toBe(true);
				expect(shot!.bytes).toBeGreaterThan(200);
				expect(readFileSync(shot!.path).subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
			}
		}

		const manifestPath = join(outDir, 'manifest.json');
		expect(existsSync(manifestPath)).toBe(true);
		const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
		expect(manifest[0].listedStates).toEqual(listedStates);

		const cliOut = join(workDir, 'cli-shots');
		const exitCode = await runCaptureStatesCli([
			contractFile,
			'--out',
			cliOut,
			'--themes',
			'light,dark'
		]);
		expect(exitCode).toBe(0);
		expect(existsSync(join(cliOut, 'manifest.json'))).toBe(true);
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
}, 30_000);

test('state capture reports unknown state names and unresolvable modules as skipped, never captured', async () => {
	const workDir = createTempDirectorySync('efbk7s-capture-skip-');
	const outDir = join(workDir, 'shots');
	try {
		writeFileSync(
			join(workDir, '01-select.json'),
			JSON.stringify({
				module: 'reports.component.select',
				instructions:
					'Locked contract:\n' +
					JSON.stringify({ states: ['default', 'totally-unknown-state'], exampleTests: [] })
			})
		);
		writeFileSync(
			join(workDir, '02-missing.json'),
			JSON.stringify({
				module: 'reports.component.does-not-exist',
				instructions:
					'Locked contract:\n' + JSON.stringify({ states: ['default'], exampleTests: [] })
			})
		);
		const summaries = await captureContractStates(root, workDir, outDir, { themes: ['light'] });
		expect(summaries).toHaveLength(2);
		const selectSummary = summaries.find((s) => s.unitId === 'reports.component.select')!;
		expect(selectSummary.captured.map((c) => c.state)).toEqual(['default']);
		expect(selectSummary.skipped).toHaveLength(1);
		expect(selectSummary.skipped[0].state).toBe('totally-unknown-state');

		const missingSummary = summaries.find((s) => s.unitId === 'reports.component.does-not-exist')!;
		expect(missingSummary.captured).toEqual([]);
		expect(missingSummary.skipped).toHaveLength(1);
		expect(missingSummary.skipped[0].state).toBe('*');
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
}, 30_000);

test('state names match contract props exactly: no substrings, no invented states, no keyed snippet', () => {
	const unit = {
		contract: {
			inputs: [
				{ name: 'C.active', type: 'boolean', default: false },
				{ name: 'C.children', type: 'Snippet', required: true, description: 'option list' }
			]
		}
	};
	const { states, skipped } = extractStatesFromSpec({ states: ['inactive', 'active'] }, unit);
	expect(states.map((s) => [s.id, s.props.active])).toEqual([['active', true]]);
	expect(skipped.map((s) => s.state)).toEqual(['inactive']);
	expect(JSON.stringify(states)).not.toContain('<option');
	const none = extractStatesFromSpec({ exampleTests: [] }, unit);
	expect(none.states).toEqual([]);
	expect(none.skipped.map((s) => s.state)).toEqual(['*']);
});

test('capture command exits non-zero on skipped states unless --allow-skipped is passed', async () => {
	const workDir = createTempDirectorySync('efbk7s-capture-exit-');
	const contractFile = join(workDir, 'select.json');
	try {
		writeFileSync(
			contractFile,
			JSON.stringify({
				module: 'reports.component.select',
				instructions: 'Locked contract:\n' + JSON.stringify({ states: ['default', 'undisabled'] })
			})
		);
		const args = [contractFile, '--out', join(workDir, 'shots'), '--themes', 'light'];
		expect(await runCaptureStatesCli(args)).toBe(1);
		expect(await runCaptureStatesCli([...args, '--allow-skipped'])).toBe(0);
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
}, 30_000);
