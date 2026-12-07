import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { isExpectedCliError } from '../src/core/development-tooling/errors';
import { findGuide } from '../src/guides/development-tooling/guide';
import { renderGuide } from '../src/guides/development-tooling/render';
import {
	detectFrameworkProfile,
	findFrameworkProfile,
	frameworkProfiles,
	requireFrameworkProfile,
	supportedFrameworkIds,
	sveltekitProfile
} from '../src/workflows/projects-sessions/frameworkProfiles';
import type { FrameworkProfile } from '../src/workflows/projects-sessions/frameworkProfiles';

async function withTempDir(run: (root: string) => Promise<void>): Promise<void> {
	const root = await mkdtemp(join(tmpdir(), 'harness-framework-'));
	try {
		await run(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

test('framework registry exposes sveltekit as the only supported profile with scaffold and instructions', async () => {
	expect(frameworkProfiles).toEqual([sveltekitProfile]);
	expect(supportedFrameworkIds()).toEqual(['sveltekit']);
	expect(findFrameworkProfile('sveltekit')).toBe(sveltekitProfile);
	expect(findFrameworkProfile('SvelteKit')).toBe(sveltekitProfile);
	expect(findFrameworkProfile('rust')).toBeUndefined();

	expect(sveltekitProfile.scaffold.projectKind).toBe('app');
	expect(sveltekitProfile.scaffold.projectTemplateCommand).toContain('harness new');
	expect(sveltekitProfile.scaffold.appOnlyKinds).toEqual(
		expect.arrayContaining(['component', 'view', 'layout', 'api', 'store', 'hook', 'e2e'])
	);
	expect(sveltekitProfile.scaffold.appOnlyKinds).not.toContain('game-view');
	expect(sveltekitProfile.scaffold.supportedKinds).not.toContain('mechanic');

	await expect(access(sveltekitProfile.instructionsFile)).resolves.toBeUndefined();
	for (const snippet of [
		'$state',
		'$props',
		'src/routes/',
		'+page.svelte',
		'+server.ts',
		'PageServerLoad',
		'svelte.config.js',
		'vitest',
		'playwright'
	]) {
		expect(sveltekitProfile.instructions).toContain(snippet);
	}
});

test('detects sveltekit checkouts via project detection markers', async () => {
	await withTempDir(async (root) => {
		await writeFile(join(root, 'svelte.config.js'), 'export default {};\n');
		const detected = await detectFrameworkProfile(root);
		expect(detected).toEqual({ ok: true, profile: sveltekitProfile });
		expect(await requireFrameworkProfile(root)).toBe(sveltekitProfile);
	});

	await withTempDir(async (root) => {
		await writeFile(
			join(root, 'package.json'),
			JSON.stringify({ devDependencies: { '@sveltejs/kit': '^2.0.0' } })
		);
		const detected = await detectFrameworkProfile(root);
		expect(detected).toEqual({ ok: true, profile: sveltekitProfile });
	});

	await withTempDir(async (root) => {
		await writeFile(
			join(root, 'package.json'),
			JSON.stringify({ scripts: { check: 'svelte-kit sync && svelte-check' } })
		);
		const detected = await detectFrameworkProfile(root);
		expect(detected).toEqual({ ok: true, profile: sveltekitProfile });
	});
});

test('refuses a Cargo.toml-only checkout with a one-line message naming supported stacks and #1251', async () => {
	await withTempDir(async (root) => {
		await writeFile(join(root, 'Cargo.toml'), '[package]\nname = "demo"\nversion = "0.1.0"\n');

		const result = await detectFrameworkProfile(root);
		expect(result.ok).toBe(false);
		if (result.ok) return;

		expect(result.detectedStack).toBe('rust');
		expect(result.trackedIssueUrl).toBe('https://github.com/dafuga/harness/issues/1251');
		expect(result.message).not.toContain('\n');
		expect(result.message).toContain('sveltekit');
		expect(result.message).toContain('#1251');
		expect(result.message).toContain('https://github.com/dafuga/harness/issues/1251');

		let thrown: unknown;
		try {
			await requireFrameworkProfile(root);
		} catch (error) {
			thrown = error;
		}
		expect(isExpectedCliError(thrown)).toBe(true);
		expect((thrown as Error).message).toBe(result.message);
	});
});

test('refuses an unknown checkout with a one-line message naming supported stacks', async () => {
	await withTempDir(async (root) => {
		const result = await detectFrameworkProfile(root);
		expect(result.ok).toBe(false);
		if (result.ok) return;

		expect(result.detectedStack).toBeUndefined();
		expect(result.message).not.toContain('\n');
		expect(result.message).toContain('sveltekit');
	});
});

test('supports injecting custom profiles for downstream prompt tests', async () => {
	await withTempDir(async (root) => {
		const fakeProfile: FrameworkProfile = {
			...sveltekitProfile,
			id: 'custom-stack',
			name: 'Custom',
			detect: async () => true,
			instructions: 'Use Custom stack conventions.'
		};
		const result = await detectFrameworkProfile(root, [fakeProfile]);
		expect(result).toEqual({ ok: true, profile: fakeProfile });
	});
});

test('harness info framework prints the active sveltekit profile and its instructions', () => {
	const guide = findGuide('framework');
	expect(guide?.topic).toBe('framework');
	const rendered = renderGuide(guide!);

	expect(rendered).toContain('sveltekit');
	expect(rendered).toContain('Svelte 5 runes');
	expect(rendered).toContain('+page');
	expect(rendered).toContain('+server');
	expect(rendered).toContain('Load functions');
	expect(rendered).toContain('Adapter');
	expect(rendered).toContain('Test commands');
	expect(rendered).toContain('#1251');
});
