import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runFactoryReferenceCheck } from '../../../src/commands/development-tooling/factory-command/factoryReferenceCli';
import { withTempDir } from '../../support/temporary';

function writeJson(root: string, rel: string, value: unknown): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, JSON.stringify(value, null, 2));
}

function writeText(root: string, rel: string, text: string): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, text);
}

function seedFactory(
	root: string,
	name: string,
	opts: {
		placement?: string;
		summary?: string;
		built?: boolean;
		inputs?: string[];
		outputs?: string[];
		modules?: string[];
	} = {}
): void {
	const placement = opts.placement ?? 'client';
	writeJson(root, `designs/factories/${name}/factory.json`, {
		schemaVersion: 1,
		name,
		summary: opts.summary ?? `${name} fixture`,
		...(opts.modules ? { modules: opts.modules } : {}),
		steps: [{ id: 'run', placement, inputs: opts.inputs ?? [], outputs: opts.outputs ?? [] }],
		interface: {
			inputs: (opts.inputs ?? []).map((n) => ({ name: n, type: 'string' })),
			outputs: (opts.outputs ?? []).map((n) => ({ name: n, type: 'string' })),
			errors: []
		}
	});
	if (opts.built === false) return;
	writeText(
		root,
		`output/built-factories/${name}/steps/run/run.ts`,
		'export function executeRun() {}\n'
	);
}
test('passes when referenced factories exist, are built, on the right side, and wired correctly', () =>
	withTempDir('factory-ref-ok-', async (root) => {
		seedFactory(root, 'DemoFactory', {
			placement: 'client',
			inputs: ['query'],
			outputs: ['items']
		});
		seedFactory(root, 'DemoServerFactory', { placement: 'server' });
		writeText(
			root,
			'packages/hub/src/lib/factories/hubApiFactoryDispatch.ts',
			`export const HUB_API_FACTORY_BINDINGS = [bind('DemoServerFactory', ['/api/demo'], ['GET'])];\nconst WORKER_HANDLERS = {\n\tDemoServerFactory: handleDemo\n};\n`
		);
		writeText(
			root,
			'packages/hub/src/built/pages/DemoPage.svelte',
			`<script lang="ts">import { runDemo } from '../../lib/factories/DemoFactory'; const x = DemoFactory({ query: 'hi' });</script><main data-part="DemoPage"></main>`
		);
		writeText(
			root,
			'prototype.html',
			`<section data-page="DemoPage"><h2>Factories used</h2><h3>Client (Shared)</h3><ul><li>DemoFactory</li></ul><h3>Server (Cloudflare)</h3><ul><li>DemoServerFactory</li></ul></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.valid).toBe(true);
		expect(result.errors).toEqual([]);
	}));

test('errors on missing factory and warns on planned / not in repo yet factories', () =>
	withTempDir('factory-ref-planned-', async (root) => {
		const plannedNames = [
			'BuildStatusFactory',
			'PartsHistoryFactory',
			'NotificationsFactory',
			'NotificationsServerFactory',
			'MergesServerFactory',
			'BackupServerFactory'
		];
		writeText(
			root,
			'prototype.html',
			`<section data-page="HomePage"><h2>Factories used</h2><ul>${plannedNames.map((n) => `<li>${n} (planned / not in repo yet)</li>`).join('')}<li>GhostFactory</li></ul></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.valid).toBe(false);
		expect(result.errors.map((e) => e.factory)).toEqual(['GhostFactory']);
		expect(result.errors[0].code).toBe('missing-factory');
		expect(result.warnings.map((w) => w.factory).sort()).toEqual([...plannedNames].sort());
		expect(result.warnings.every((w) => w.code === 'planned-factory')).toBe(true);
	}));

test('detects wrong-side placement for ProtectedBrowserFactory relay and client/server mismatches', () =>
	withTempDir('factory-ref-side-', async (root) => {
		seedFactory(root, 'ProtectedBrowserFactory', {
			placement: 'server',
			summary: 'Relays signed phone approval offers through POST /api/protected-browser.'
		});
		seedFactory(root, 'ClientOnlyFactory', { placement: 'client' });
		writeText(
			root,
			'prototype.html',
			`<section data-page="VaultPage"><h2>Factories used</h2><h3>Client (Shared)</h3><ul><li>ProtectedBrowserFactory</li></ul><h3>Server (Cloudflare)</h3><ul><li>ClientOnlyFactory</li></ul></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.valid).toBe(false);
		const sideErrors = result.errors.filter((e) => e.code === 'wrong-side-placement');
		expect(sideErrors).toHaveLength(2);
		expect(sideErrors.some((e) => e.message.includes('POST /api/protected-browser'))).toBe(true);
	}));

test('detects platform-only group mismatch against harness.platforms.json and adapters', () =>
	withTempDir('factory-ref-platform-', async (root) => {
		seedFactory(root, 'WebOnlyFactory', { placement: 'client' });
		seedFactory(root, 'AndroidOnlyFactory', { placement: 'client' });
		writeJson(root, 'harness.platforms.json', {
			schemaVersion: 1,
			platforms: [
				{ id: 'web', status: 'configured' },
				{ id: 'android', status: 'not-configured' }
			]
		});
		writeText(root, 'packages/hub/src/adapters/webAdapter.ts', 'export const web = true;\n');
		writeText(
			root,
			'prototype.html',
			`<section data-page="AppsPage"><script type="application/json">{"pages":{"apps":{"factoriesUsed":{"platforms":{"web":["WebOnlyFactory"],"android":["AndroidOnlyFactory"]}}}}}</script></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		const platErrors = result.errors.filter((e) => e.code === 'platform-mismatch');
		expect(platErrors).toHaveLength(1);
		expect(platErrors[0].factory).toBe('AndroidOnlyFactory');
	}));

test('detects components referencing factories in prototype metadata and Svelte source', () =>
	withTempDir('factory-ref-component-', async (root) => {
		seedFactory(root, 'TasksFactory', { placement: 'client' });
		writeText(
			root,
			'packages/hub/src/built/components/TaskRow.svelte',
			`<script lang="ts">import { load } from '../../lib/factories/TasksFactory';</script><div>Row</div>`
		);
		writeText(
			root,
			'prototype.html',
			`<section data-page="TasksPage"><div data-part="TaskBadge" data-props="label,status">Calls TasksFactory</div></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		const compErrors = result.errors.filter((e) => e.code === 'component-references-factory');
		expect(compErrors.some((e) => e.component === 'TaskRow')).toBe(true);
		expect(compErrors.some((e) => e.component === 'TaskBadge')).toBe(true);
	}));

test('detects page/design import drift and declared modules/inputs/outputs mismatches', () =>
	withTempDir('factory-ref-wiring-', async (root) => {
		seedFactory(root, 'ListedFactory', {
			placement: 'client',
			inputs: ['projectId'],
			outputs: ['rows'],
			modules: ['modA']
		});
		seedFactory(root, 'ExtraFactory', {
			placement: 'client',
			inputs: ['id'],
			outputs: ['data']
		});
		seedFactory(root, 'MissingUseFactory', { placement: 'client' });
		writeText(
			root,
			'packages/hub/src/built/pages/BoardPage.svelte',
			`<script lang="ts">import { a } from '../../lib/factories/ListedFactory'; import { b } from '../../lib/factories/ExtraFactory'; ListedFactory({ wrongArg: 1 });</script>`
		);
		writeJson(root, 'designs/pages/BoardPage.json', {
			name: 'BoardPage',
			factoriesUsed: {
				shared: [
					{
						name: 'ListedFactory',
						inputs: ['otherInput'],
						outputs: ['otherOut'],
						modules: ['modB']
					},
					{ name: 'MissingUseFactory' }
				]
			}
		});
		const result = await runFactoryReferenceCheck({ root, target: 'BoardPage' });
		const codes = new Set(result.errors.map((e) => e.code));
		expect(codes.has('page-uses-unlisted-factory')).toBe(true);
		expect(codes.has('design-lists-unused-factory')).toBe(true);
		expect(
			result.errors.filter((e) => e.code === 'interface-mismatch').length
		).toBeGreaterThanOrEqual(3);
	}));
