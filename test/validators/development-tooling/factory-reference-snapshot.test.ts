import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	buildReferenceCropsManifest,
	writeReferencePlanDocument
} from '../../../src/commands/planning-collaboration/design-command/prototypePlanArtifacts';
import { sha256Hex } from '../../../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { FactoryReferenceCheckValidator } from '../../../src/validators/development-tooling/FactoryReferenceCheckValidator';
import { withTempDir } from '../../support/temporary';

const validator = new FactoryReferenceCheckValidator();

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
	withTempDir('proto-snapshot-check-', (root) => {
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
		const result = validator.validate({ root });
		expect(result.checkedSources).toContain(`${planDir}/prototype-snapshot.html`);
		expect(result.valid).toBe(false);
		expect(result.errors.map((e) => e.factory)).toEqual(['ProtoOnlyMissingFactory']);
		expect(result.warnings.map((w) => w.factory).sort()).toEqual([
			'NotificationsFactory',
			'NotificationsServerFactory'
		]);
	}));
