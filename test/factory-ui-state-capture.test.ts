import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_INDEX_PATH,
	UI_SCREENSHOT_VIEWPORTS
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import {
	captureAndVerifyUiPlanStates,
	resolveReachForTarget,
	type UiStateRenderRequest
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const header = 'packages/reports/src/Panel.svelte';
const footer = 'src/Footer.svelte';
const planSha256 = 'a'.repeat(64);
const planCommit = 'b'.repeat(40);
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

const prepared = [
	{
		part: 'Header',
		target: header,
		path: header,
		planSha256,
		componentName: 'Panel',
		content: 'Header instructions',
		sharedDependencies: []
	},
	{
		part: 'Footer',
		target: footer,
		path: footer,
		planSha256,
		componentName: 'Footer',
		content: 'Footer instructions',
		sharedDependencies: []
	}
];
const code = JSON.stringify({
	files: [
		{ path: header, content: '<section data-part="Header">Ok</section>' },
		{ path: footer, content: '<footer data-part="Footer">Ok</footer>' }
	]
});
const codeSha256 = digest(code);

const approvedPlan = {
	uiWiring: {
		states: [
			{ name: 'populated', when: 'items loaded', shows: 'cards' },
			{ name: 'empty', when: 'no items', shows: 'empty notice' },
			{ name: 'offline', notApplicable: 'local only' }
		]
	}
};

function renderWithSave(req: UiStateRenderRequest, viewports = req.viewports) {
	const shots = viewports.map((vp) => {
		const bytes = syntheticPng(vp.width, vp.height);
		const sha256 = digest(bytes);
		return {
			width: vp.width,
			height: vp.height,
			bytes,
			sha256,
			fullPage: { width: vp.width, height: vp.height, bytes, sha256 }
		};
	});
	return saveUiPart(req.outDir, shots, {
		part: req.target.part,
		target: req.target.path,
		planSha256: req.planSha256,
		codeSha256: req.codeSha256,
		state: req.state,
		buildId: req.buildId,
		projectId: req.projectId,
		capturedAt: new Date().toISOString(),
		capturedHost: UI_SCREENSHOT_HOST
	});
}

test('captures every prepared module across applicable plan states with distinct fixtures and verifies all viewports', async () => {
	await withTempDir('ui-state-capture-pass-', async (outDir) => {
		const calls: UiStateRenderRequest[] = [];
		const index = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: prepared.map((row) => ({ part: row.part, path: row.path })),
				codeSha256,
				planSha256,
				planCommit,
				projectId: 'harness-test',
				plan: approvedPlan,
				visualFixture: { visualFixtureSha256: 'c'.repeat(64) },
				visualFixtures: {
					empty: { rows: [] },
					populated: { rows: ['Item 1'] }
				}
			},
			{
				renderState(req) {
					calls.push(req);
					renderWithSave(req);
				}
			}
		);
		expect(calls.map((c) => [c.target.part, c.state])).toEqual([
			['Header', 'empty'],
			['Header', 'populated'],
			['Footer', 'empty'],
			['Footer', 'populated']
		]);
		const fixtures = calls.map((c) => c.visualFixture);
		expect(new Set(fixtures).size).toBe(4);
		expect(fixtures[0]).toMatchObject({
			state: 'empty',
			part: 'Header',
			rows: [],
			planState: { name: 'empty', shows: 'empty notice' }
		});
		expect(fixtures[1]).toMatchObject({
			state: 'populated',
			part: 'Header',
			rows: ['Item 1'],
			planState: { name: 'populated', shows: 'cards' }
		});
		expect(index.entries).toHaveLength(12);
		expect(existsSync(join(outDir, UI_SCREENSHOT_INDEX_PATH))).toBe(true);
		const parsed = JSON.parse(readFileSync(join(outDir, UI_SCREENSHOT_INDEX_PATH), 'utf8'));
		expect(parsed.entries).toHaveLength(12);
	});
});

test('fails closed when renderState is missing or plan has no applicable states', async () => {
	await withTempDir('ui-state-capture-fail-', async (outDir) => {
		await expect(
			captureAndVerifyUiPlanStates({
				root: outDir,
				outDir,
				targets: [{ part: 'Header', path: header }],
				codeSha256,
				planSha256,
				planCommit,
				plan: approvedPlan
			})
		).rejects.toThrow(/TEST_FACTORY_FAILED: Missing live render callback/);

		const renderState = vi.fn();
		await expect(
			captureAndVerifyUiPlanStates(
				{
					root: outDir,
					outDir,
					targets: [{ part: 'Header', path: header }],
					codeSha256,
					planSha256,
					plan: { uiWiring: { states: [{ name: 'offline', notApplicable: 'local' }] } }
				},
				{ renderState }
			)
		).rejects.toThrow(
			/TEST_FACTORY_FAILED: Missing screenshot proof for Header \(no applicable plan states\)/
		);
		expect(renderState).not.toHaveBeenCalled();
	});
});

test('fails closed when a viewport is missing', async () => {
	await withTempDir('ui-state-capture-missing-vp-', async (outDir) => {
		await expect(
			captureAndVerifyUiPlanStates(
				{
					root: outDir,
					outDir,
					targets: [{ part: 'Header', path: header }],
					codeSha256,
					planSha256,
					planStates: ['empty']
				},
				{
					renderState(req) {
						renderWithSave(
							req,
							UI_SCREENSHOT_VIEWPORTS.filter((v) => v.name !== 'tablet')
						);
					}
				}
			)
		).rejects.toThrow(/TEST_FACTORY_FAILED: Missing screenshot proof for Header empty tablet/);
	});
});

test('Vault 025618 regression: child VaultRequestCard skips page-owned history reach clicks while HubVaultPage runs them and unowned selectors fail loudly', async () => {
	const cardPath = 'packages/reports/src/built/components/VaultRequestCard.svelte';
	const pagePath = 'packages/reports/src/built/pages/HubVaultPage.svelte';
	const plan = {
		uiWiring: {
			bindings: [
				{ kind: 'field', component: cardPath, selector: 'main .ny-grid', prop: 'request' },
				{ kind: 'field', component: pagePath, selector: 'ul.ny-grid', prop: 'requests' },
				{ kind: 'action', component: pagePath, selector: 'button#pg-history', prop: 'history' }
			],
			states: [
				{
					name: 'populated',
					when: 'populated',
					shows: 'pending cards',
					fixtureProps: {
						[cardPath]: { request: { id: 'r1', status: 'pending' } },
						[pagePath]: { requests: [{ id: 'r1', status: 'pending' }] }
					}
				},
				{
					name: 'history',
					when: 'history clicked',
					shows: 'history cards',
					fixtureProps: {
						[cardPath]: { request: { id: 'r2', status: 'approved' } },
						[pagePath]: { requests: [{ id: 'r2', status: 'approved' }] }
					},
					reach: { clicks: [{ selector: 'button#pg-history' }] }
				}
			]
		}
	};

	const historyEntry = plan.uiWiring.states[1] as Record<string, unknown>;
	expect(resolveReachForTarget(plan, { part: 'VaultRequestCard', path: cardPath }, 'history', historyEntry)).toBe(false);
	expect(resolveReachForTarget(plan, { part: 'HubVaultPage', path: pagePath }, 'history', historyEntry)).toBe(true);

	// Unowned selector must fail loudly, never skip silently.
	expect(() =>
		resolveReachForTarget(plan, { part: 'VaultRequestCard', path: cardPath }, 'history', {
			name: 'history',
			reach: { clicks: [{ selector: 'button#pg-nonexistent' }] }
		})
	).toThrow(/TEST_FACTORY_FAILED: State "history" reach click selector "button#pg-nonexistent" is not owned by any component/);

	// End-to-end: VaultRequestCard passes history without clicks (no reach passed), while HubVaultPage receives reach and fails if button#pg-history is missing.
	await withTempDir('ui-state-capture-vault-reach-', async (outDir) => {
		const seenReach = new Map<string, unknown>();
		const published = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: [
					{ part: 'VaultRequestCard', path: cardPath },
					{ part: 'HubVaultPage', path: pagePath }
				],
				codeSha256,
				planSha256,
				planCommit,
				plan
			},
			{
				renderState(req) {
					const ps = req.visualFixture.planState as Record<string, unknown> | undefined;
					seenReach.set(`${req.target.part}:${req.state}`, ps?.reach);
					const shots = req.viewports.map((vp) => {
						const raw = syntheticPng(vp.width, vp.height);
						const bytes = ps?.reach ? Buffer.concat([raw, Buffer.from(req.state)]) : raw;
						return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
					});
					saveUiPart(req.outDir, shots, {
						part: req.target.part,
						target: req.target.path,
						planSha256: req.planSha256,
						codeSha256: req.codeSha256,
						state: req.state,
						buildId: req.buildId,
						projectId: req.projectId,
						capturedAt: new Date().toISOString(),
						capturedHost: UI_SCREENSHOT_HOST
					});
				}
			}
		);
		expect(seenReach.get('VaultRequestCard:history')).toBeUndefined();
		expect(seenReach.get('HubVaultPage:history')).toEqual({ clicks: [{ selector: 'button#pg-history' }] });
		expect(published.skippedStates).toEqual([
			{
				targetId: 'VaultRequestCard',
				target: cardPath,
				state: 'history',
				reason: 'state owned by page (no child-distinct reach or fixtureProps)'
			}
		]);
		expect(published.entries.length).toBe(9);
	});
});
