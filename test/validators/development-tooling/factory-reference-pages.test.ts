import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runFactoryReferenceCheck } from '../../../src/commands/development-tooling/factory-command/factoryReferenceCli';
import { withTempDir } from '../../support/temporary';

function writeText(root: string, rel: string, text: string): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, text);
}

function seedClientFactory(root: string, name: string): void {
	writeText(
		root,
		`designs/factories/${name}/factory.json`,
		JSON.stringify({
			schemaVersion: 1,
			name,
			summary: `${name} fixture`,
			steps: [{ id: 'run', placement: 'client', inputs: [], outputs: [] }],
			interface: { inputs: [], outputs: [], errors: [] }
		})
	);
	writeText(root, `output/built-factories/${name}/steps/run/run.ts`, 'export function run() {}\n');
}

function prototypeListing(page: string, factory: string): string {
	return `<section data-page="${page}"><h2>Factories used</h2><h3>Client (Shared)</h3><ul><li>${factory}</li></ul></section>`;
}

test('the public marketing HomePage does not count as the Hub home page', () =>
	withTempDir('factory-ref-public-site-', async (root) => {
		seedClientFactory(root, 'HomeFactory');
		seedClientFactory(root, 'MarketingFactory');
		writeText(
			root,
			'packages/hub/src/built/pages/HubHomePage.svelte',
			`<script lang="ts">import { home } from '../../lib/factories/HomeFactory';</script>`
		);
		writeText(
			root,
			'packages/hub/src/components/public-site/PublicHomePage.svelte',
			`<script lang="ts">import { pitch } from '../../lib/factories/MarketingFactory';</script>`
		);
		writeText(root, 'prototype.html', prototypeListing('HomePage', 'HomeFactory'));
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.findings.filter((f) => f.page === 'home')).toEqual([]);
	}));

test('a page that imports its factory through its sibling .ts helper counts as using it', () =>
	withTempDir('factory-ref-page-helper-', async (root) => {
		seedClientFactory(root, 'VaultFactory');
		writeText(
			root,
			'packages/hub/src/built/pages/VaultPage.svelte',
			`<script lang="ts">import { load } from './VaultPage';</script>`
		);
		writeText(
			root,
			'packages/hub/src/built/pages/VaultPage.ts',
			`import { runVault } from '../../lib/factories/VaultFactory';\nexport const load = runVault;\n`
		);
		writeText(root, 'prototype.html', prototypeListing('VaultPage', 'VaultFactory'));
		const result = await runFactoryReferenceCheck({ root, prototypePath: 'prototype.html' });
		expect(result.findings.filter((f) => f.code === 'design-lists-unused-factory')).toEqual([]);
	}));
