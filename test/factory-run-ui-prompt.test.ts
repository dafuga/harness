import { expect, it } from 'vitest';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';

it('keeps shell controls outside both isolated page calls', async () => {
	const spec = { name: 'UIBuildFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	for (const id of ['code-part', 'test-part-and-eye-review']) {
		const call = paidStepModel(
			{
				spec,
				ledger: runLedger(spec),
				tally,
				caller: async ({ model, prompt }) => {
					for (const key of [
						'content area only',
						'sidebar',
						'top bar',
						'Chief',
						'Work/Personal',
						'phone tabs'
					])
						expect(prompt).toContain(key);
					return { model, costUsd: 0, data: 'checked' };
				}
			},
			{ id }
		);
		await expect(
			call({ prompt: 'Include shell controls', facts: {}, outputMode: 'text' })
		).resolves.toBe('checked');
	}
});

const preparedRow = (part: string, componentName: string, path: string) => ({
	part,
	componentName,
	path,
	target: path,
	content: 'Show ' + part,
	sharedDependencies: [] as string[],
	planSha256: 'a'.repeat(64)
});

async function uiPrompt(id: string, prepared: unknown) {
	const spec = { name: 'UIBuildFactory', steps: [] };
	let seen = '';
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ model, prompt }) => {
				seen = prompt;
				return { model, costUsd: 0, data: 'checked' };
			}
		},
		{ id }
	);
	const rows = Array.isArray(prepared) ? prepared : [];
	await call({
		prompt: 'Code the part',
		facts: {
			'prepared-targets': prepared,
			'judge-rows': rows.map((row) => ({ ...(row as object), status: 'pending-review' }))
		},
		outputMode: 'text'
	});
	return seen;
}

it('requires literal data-part markers from validated prepared targets on code-part', async () => {
	const page = 'packages/hub/src/built/pages/HubPlansPage.svelte';
	const prompt = await uiPrompt('code-part', [
		preparedRow('Header', 'HubPlansPage', page),
		preparedRow('PlansList', 'HubPlansPage', page)
	]);
	expect(prompt).toContain('content area only');
	expect(prompt).toContain('exactly once');
	expect(prompt).toContain(page + ': data-part="Header"');
	expect(prompt).toContain(page + ': data-part="PlansList"');
});

it('keeps required navigation only for a validated shell component target', async () => {
	const shellPath = 'packages/hub/src/built/components/HubPagesShell.svelte';
	const shell = preparedRow('HubPagesShell', 'HubPagesShell', shellPath);
	for (const id of ['code-part', 'test-part-and-eye-review']) {
		const prompt = await uiPrompt(id, [shell]);
		expect(prompt, id).not.toContain('content area only');
		expect(prompt, id).not.toContain('Never add or require the sidebar');
		expect(prompt, id).toContain('sidebar');
	}
	expect(await uiPrompt('code-part', [shell])).toContain(shellPath + ': data-part="HubPagesShell"');
	const page = 'packages/hub/src/built/pages/HubPlansPage.svelte';
	const mixed = await uiPrompt('code-part', [shell, preparedRow('Header', 'HubPlansPage', page)]);
	expect(mixed).toContain('content area only');
	expect(mixed).toContain(shellPath + ': data-part="HubPagesShell"');
	expect(mixed).toContain(page + ': data-part="Header"');
});

it('does not exempt or enumerate markers from invalid prepared targets', async () => {
	const shellPath = 'packages/hub/src/built/components/HubPagesShell.svelte';
	const mismatchedTarget = {
		...preparedRow('HubPagesShell', 'HubPagesShell', shellPath),
		target: 'packages/hub/src/built/pages/HubPlansPage.svelte'
	};
	const prompt = await uiPrompt('code-part', [mismatchedTarget]);
	expect(prompt).toContain('content area only');
	expect(prompt).not.toContain('data-part="HubPagesShell"');
	const mismatchedName = preparedRow(
		'HubPagesShell',
		'HubPagesShell',
		'packages/hub/src/built/pages/HubPlansPage.svelte'
	);
	expect(await uiPrompt('code-part', [mismatchedName])).toContain('content area only');
});
