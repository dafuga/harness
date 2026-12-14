import { describe, expect, test } from 'vitest';
import { checkUiModule, uiModuleCheckIssues } from '../src/commands/development-tooling/factory-command/moduleUnitTestUiCheck';

const PLAN_SHA = 'a'.repeat(64);
const PAGE_PATH = 'packages/reports/src/built/pages/HubVaultPage.svelte';
const CARD_PATH = 'packages/reports/src/built/components/VaultRequestCard.svelte';

const PREPARED = [
	{
		part: 'HubVaultPage',
		path: PAGE_PATH,
		target: PAGE_PATH,
		planSha256: PLAN_SHA,
		componentName: 'HubVaultPage',
		content: '',
		sharedDependencies: ['VaultRequestCard']
	},
	{
		part: 'VaultRequestCard',
		path: CARD_PATH,
		target: CARD_PATH,
		planSha256: PLAN_SHA,
		componentName: 'VaultRequestCard',
		content: '',
		sharedDependencies: []
	}
];

const JUDGE = PREPARED.map((row) => ({ ...row, status: 'pending-review' as const }));

function makeInputs(files: Array<{ path: string; content: string }>) {
	return {
		'prepared-targets': PREPARED,
		'judge-rows': JUDGE,
		planSha256: PLAN_SHA,
		'ui-part-code': JSON.stringify({ files })
	};
}

describe('moduleUnitTestUiCheck diagnostics & code-part parity', () => {
	test('reports exact file, part, and count on duplicate data-part (Vault 002445 case)', async () => {
		const bundle = JSON.stringify({
			files: [
				{ path: PAGE_PATH, content: '<section data-part="HubVaultPage"><h1>Vault</h1></section>' },
				{
					path: CARD_PATH,
					content:
						'<script lang="ts">let { request }: { request?: { id: string } | null } = $props();</script>' +
						'{#if request}<article data-part="VaultRequestCard">{request.id}</article>' +
						'{:else}<article data-part="VaultRequestCard">Empty</article>{/if}'
				}
			]
		});
		const issues = await uiModuleCheckIssues(PREPARED, bundle);
		expect(issues).toEqual([
			`${CARD_PATH}: Duplicate data-part="VaultRequestCard" (found 2 times; must appear exactly once in ${CARD_PATH})`
		]);
		await expect(
			checkUiModule(makeInputs(JSON.parse(bundle).files))
		).rejects.toMatchObject({
			code: 'MODULE_UNIT_TESTS_FAILED',
			message: expect.stringContaining(`Duplicate data-part="VaultRequestCard" (found 2 times`)
		});
	});

	test('reports exact file and compiler line on Svelte compile error', async () => {
		const broken = '<section data-part="HubVaultPage">\n  {#if true}\n    <p>unclosed\n</section>';
		const bundle = JSON.stringify({
			files: [
				{ path: PAGE_PATH, content: broken },
				{ path: CARD_PATH, content: '<article data-part="VaultRequestCard">ok</article>' }
			]
		});
		const issues = await uiModuleCheckIssues(PREPARED, bundle);
		expect(issues.some((m) => m.includes(PAGE_PATH) && /Svelte compile error line \d+/.test(m))).toBe(true);
		await expect(
			checkUiModule(makeInputs(JSON.parse(bundle).files))
		).rejects.toMatchObject({
			code: 'MODULE_UNIT_TESTS_FAILED',
			message: expect.stringMatching(new RegExp(`${PAGE_PATH}.*Svelte compile error line \\d+`))
		});
	});

	test('reports missing data-part, missing file, and unexpected file with exact names', async () => {
		const bundle = JSON.stringify({
			files: [
				{ path: PAGE_PATH, content: '<section><h1>Vault</h1></section>' },
				{ path: 'packages/reports/src/built/components/Extra.svelte', content: '<div />' }
			]
		});
		const issues = await uiModuleCheckIssues(PREPARED, bundle);
		expect(issues.some((m) => m.includes('Extra.svelte: Unexpected file'))).toBe(true);
		expect(issues.some((m) => m.includes(`${CARD_PATH}: Missing required file`))).toBe(true);
		expect(issues.some((m) => m.includes(`${PAGE_PATH}: Missing data-part="HubVaultPage"`))).toBe(true);
	});

	test('passes valid bundle in both uiModuleCheckIssues and checkUiModule', async () => {
		const files = [
			{ path: PAGE_PATH, content: '<section data-part="HubVaultPage"><h1>Vault</h1></section>' },
			{ path: CARD_PATH, content: '<article data-part="VaultRequestCard">ok</article>' }
		];
		expect(await uiModuleCheckIssues(PREPARED, JSON.stringify({ files }))).toEqual([]);
		const res = await checkUiModule(makeInputs(files));
		expect(res.parts).toEqual(['HubVaultPage', 'VaultRequestCard']);
		expect(res.paths).toEqual([PAGE_PATH, CARD_PATH]);
	});
});
