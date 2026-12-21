import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	buildReferenceCropsManifest,
	writeReferencePlanDocument
} from '../../../src/commands/planning-collaboration/design-command/prototypePlanArtifacts';
import { sha256Hex } from '../../../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { runFactoryReferenceCheck } from '../../../src/commands/development-tooling/factory-command/factoryReferenceCli';
import { withTempDir } from '../../support/temporary';

function writeJson(root: string, rel: string, value: unknown): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, JSON.stringify(value, null, 2));
}

test('writeReferencePlanDocument stores prototype snapshot HTML and links it in plan.json', () =>
	withTempDir('proto-snapshot-write-', (root) => {
		const outDir = join(root, 'output/build-plans/prototypes/demo');
		mkdirSync(outDir, { recursive: true });
		const html =
			'<html><body><section data-page="HomePage"><h2>Factories used</h2><h3>Client (Shared)</h3><ul><li>DemoFactory</li></ul></section></body></html>';
		const source = {
			kind: 'html' as const,
			html,
			assetDir: root,
			sourcePath: 'index.html',
			artifact: 'DemoArtifact',
			version: 'v1',
			sha256: sha256Hex(html)
		};
		const manifest = buildReferenceCropsManifest(
			source,
			{
				root,
				source: 'index.html',
				outDir,
				approval: { status: 'approved', approvedBy: 'daniel' }
			},
			{ crops: {}, missing: [] },
			'2026-12-21T10:30:00Z'
		);
		const planPath = writeReferencePlanDocument(outDir, source, manifest, 'Demo');
		const plan = JSON.parse(readFileSync(planPath, 'utf8'));
		expect(plan.snapshotPath).toBe('prototype-snapshot.html');
		expect(plan.snapshotSha256).toBe(sha256Hex(html));
		expect(readFileSync(join(outDir, plan.snapshotPath), 'utf8')).toBe(html);
	}));

test('validator auto-discovers stored prototype snapshots and merges planned markers over hubContracts.json', () =>
	withTempDir('proto-snapshot-check-', async (root) => {
		const planDir = 'output/build-plans/prototypes/harness-hub';
		const html = [
			'<section data-page="HomePage">',
			'<h2>Factories used</h2>',
			'<h3>Client (Shared)</h3>',
			'<ul><li>NotificationsFactory (planned / not in repo yet)</li><li>ProtoOnlyMissingFactory</li></ul>',
			'<h3>Server (Cloudflare)</h3>',
			'<ul><li>NotificationsServerFactory (planned / not in repo yet)</li></ul>',
			'</section>'
		].join('\n');
		mkdirSync(join(root, planDir), { recursive: true });
		writeFileSync(join(root, planDir, 'prototype-snapshot.html'), html);
		writeJson(root, `${planDir}/plan.json`, {
			schemaVersion: 1,
			name: 'HarnessHub',
			snapshotPath: 'prototype-snapshot.html',
			snapshotSha256: sha256Hex(html)
		});
		writeJson(root, 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json', {
			pages: {
				home: {
					own: { c: [], a: ['NotificationsFactory'], s: ['NotificationsServerFactory'] },
					all: { c: [], a: [], s: [] },
					via: { c: [], a: [], s: [] }
				}
			},
			contracts: {
				NotificationsFactory: { id: 'NotificationsFactory', description: 'Notifications list' },
				NotificationsServerFactory: {
					id: 'NotificationsServerFactory',
					description: 'Push sender'
				}
			}
		});
		const result = await runFactoryReferenceCheck({ root });
		expect(result.checkedSources).toContain(`${planDir}/prototype-snapshot.html`);
		expect(result.valid).toBe(false);
		expect(result.errors.map((e) => e.factory)).toEqual(['ProtoOnlyMissingFactory']);
		expect(result.warnings.map((w) => w.factory).sort()).toEqual([
			'NotificationsFactory',
			'NotificationsServerFactory'
		]);
	}));

function writeText(root: string, rel: string, text: string): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, text);
}

test('does not flag type-only factory imports after an earlier value import', () =>
	withTempDir('factory-ref-type-import-', async (root) => {
		writeJson(root, 'designs/factories/FooFactory/factory.json', {
			schemaVersion: 1,
			name: 'FooFactory',
			summary: 'Foo fixture',
			steps: [{ id: 'run', placement: 'client', inputs: [], outputs: [] }],
			interface: { inputs: [], outputs: [], errors: [] }
		});
		writeText(
			root,
			'output/built-factories/FooFactory/steps/run/run.ts',
			'export function executeRun() {}\n'
		);
		writeText(
			root,
			'packages/hub/src/built/components/RowItem.svelte',
			`<script lang="ts">\n\timport ListRow from './ListRow.svelte';\n\timport type { FooRow } from './FooFactory';\n</script><div>Row</div>`
		);
		writeText(
			root,
			'prototype.html',
			`<section data-page="HomePage"><h2>Factories used</h2><ul><li>FooFactory</li></ul></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.errors.filter((e) => e.code === 'component-references-factory')).toEqual([]);
	}));

test('treats server factories imported by non-test sources outside their module as wired', () =>
	withTempDir('factory-ref-server-indirect-', async (root) => {
		for (const name of ['IndirectServerFactory', 'UnwiredServerFactory']) {
			writeJson(root, `designs/factories/${name}/factory.json`, {
				schemaVersion: 1,
				name,
				summary: name,
				steps: [{ id: 'run', placement: 'server', inputs: [], outputs: [] }],
				interface: { inputs: [], outputs: [], errors: [] }
			});
			writeText(
				root,
				`output/built-factories/${name}/steps/run/run.ts`,
				'export function executeRun() {}\n'
			);
		}
		writeText(
			root,
			'packages/hub/src/routes/api/auth/HubAuthController.ts',
			`import { handleAuth } from '../../../lib/factories/IndirectServerFactory';\nexport const run = handleAuth;\n`
		);
		writeText(
			root,
			'packages/hub/src/built/pages/SignInPage.svelte',
			'<main data-part="SignInPage"></main>'
		);
		writeText(
			root,
			'prototype.html',
			`<section data-page="SignInPage"><h2>Factories used</h2><h3>Server (Cloudflare)</h3><ul><li>IndirectServerFactory</li><li>UnwiredServerFactory</li></ul></section>`
		);
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(
			result.errors.filter((e) => e.code === 'design-lists-unused-factory').map((e) => e.factory)
		).toEqual(['UnwiredServerFactory']);
	}));
