import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { isReplacedHubPageTarget, siblingPath } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApiGit';
import { findTargetConsumers } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetConsumers';
import { runFactoryRunStep } from '../src/commands/development-tooling/factory-command/factoryRunStep';
import { uiProps } from '../src/commands/development-tooling/factory-command/factoryUiProps';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';

const ROOT = process.cwd();
const SHELL_PATH = 'packages/reports/src/built/components/HubPagesShell.svelte';

function diskResolver(specifier: string, fromPath: string): ts.SourceFile | undefined {
	if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
	const resolved = siblingPath(specifier, fromPath);
	if (!resolved || !existsSync(join(ROOT, resolved))) return undefined;
	return ts.createSourceFile(resolved, readFileSync(join(ROOT, resolved), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

describe('HubPagesShell target API, replaced-plan callers, command fault, and pin preflight', () => {
	it('parses real HubPagesShell.svelte + HubPagesShell.types.ts (Snippet + optional props) and supports Snippet<[T]>', () => {
		const src = readFileSync(join(ROOT, SHELL_PATH), 'utf8');
		const props = uiProps(src, false, diskResolver, SHELL_PATH);
		const names = props.map((p) => p.name);
		expect(names).toContain('children');
		expect(names).toContain('topbarActions');
		expect(names).toContain('sampleMode');
		expect(names).toContain('sampleNotice');
		expect(props.find((p) => p.name === 'children')?.type).toBe('Snippet');
		expect(props.find((p) => p.name === 'topbarActions')?.type).toBe('Snippet');

		const tupleSnippet = `<script lang="ts">
			import type { Snippet } from 'svelte';
			let { row }: { row?: Snippet<[string, number]> } = $props();
		</script>`;
		const tupleProps = uiProps(tupleSnippet, false, undefined, 'src/Demo.svelte');
		expect(tupleProps[0]).toEqual({ name: 'row', type: 'Snippet<[string, number]>', optional: true });
	});

	it('names file, prop, and type on every unsupported Svelte prop contract error', () => {
		const badType = `<script lang="ts">
			let { bad }: { bad: any } = $props();
		</script>`;
		expect(() => uiProps(badType, false, undefined, 'src/Bad.svelte')).toThrow(/src\/Bad\.svelte.*prop "bad".*any/i);

		const missingRequired = `<script lang="ts">
			type P = { title: string; count: number };
			let { title }: P = $props();
		</script>`;
		expect(() => uiProps(missingRequired, false, undefined, 'src/Missing.svelte')).toThrow(
			/src\/Missing\.svelte.*"count" \(number\)/i
		);
	});

	it('treats plan-replaced HubPagesShell as replaced (new plan wins) and lists real repo callers to be updated', () => {
		expect(
			isReplacedHubPageTarget({
				path: SHELL_PATH,
				content: 'HubPagesShell -> HubPagesShell.svelte\nStates: populated, workActive'
			})
		).toBe(true);

		const callers = findTargetConsumers(ROOT, SHELL_PATH);
		expect(callers.length).toBeGreaterThan(0);
		expect(callers).not.toContain(SHELL_PATH);
		expect(callers.every((c) => !c.endsWith('.test.ts'))).toBe(true);
	});

	it('stops immediately with status "command fault" (0 attempts, no Hydrogen fallback) when a step fails before any model call', async () => {
		let stepCalls = 0;
		const run = {
			input: {},
			loaded: {
				fn: async () => {
					stepCalls += 1;
					throw Object.assign(
						new Error('Cannot verify the declared target API against the pinned plan. (HubPagesShell.svelte)'),
						{ code: 'INVALID_BUILD_REQUEST' }
					);
				},
				model: {},
				actions: {}
			},
			sleep: async () => undefined,
			deps: {
				step: { id: 'code-part', kind: 'ai', ai: { model: 'muse-ember-1.1', effort: 'medium' } },
				tally: { costUsd: 0, paidCalls: 0, modelCalls: 0, actions: [] },
				modelLadder: [{ model: 'muse-ember-1.1', effort: 'medium' }],
				geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
			}
		} as unknown as FactoryStepRun;

		const { receipt } = await runFactoryRunStep(run);
		expect(stepCalls).toBe(1);
		expect(receipt.status).toBe('command fault');
		expect(receipt.attempts).toBe(0);
		expect(receipt.fallback).toBeUndefined();
		expect(receipt.errorCode).toBe('INVALID_BUILD_REQUEST');
	});

	it('passes preflight for HubPagesShell.input.json (and checks all pinned plans cleanly)', async () => {
		const pinsDir = join(ROOT, 'output/ember/opus/pins');
		const shellPin = JSON.parse(readFileSync(join(pinsDir, 'HubPagesShell.input.json'), 'utf8'));
		const shellRes = await runPinPreflight({
			root: ROOT,
			page: 'HubPagesShell',
			planCommit: shellPin.planCommit,
			planSha256: shellPin.planSha256,
			approvedPlan: shellPin.approvedPlan
		});
		expect(shellRes.issues.filter((i) => /Existing target prop contract failed/i.test(i))).toEqual([]);

		// Verify all pinned plans run through the existing-target prop contract preflight without any crash.
		const pinFiles = readdirSync(pinsDir).filter((f) => f.endsWith('.input.json'));
		expect(pinFiles.length).toBeGreaterThan(10);
		const contractFailures: string[] = [];
		for (const file of pinFiles) {
			const pin = JSON.parse(readFileSync(join(pinsDir, file), 'utf8'));
			const res = await runPinPreflight({
				root: ROOT,
				page: file.replace(/\.input\.json$/, ''),
				planCommit: pin.planCommit,
				planSha256: pin.planSha256,
				approvedPlan: pin.approvedPlan
			});
			for (const issue of res.issues) {
				if (/Existing target prop contract failed/i.test(issue)) contractFailures.push(`${file}: ${issue}`);
			}
		}
		expect(contractFailures).toEqual([]);
	});
});
