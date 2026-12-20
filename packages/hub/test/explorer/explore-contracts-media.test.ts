import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExplorePartDetail from '../../src/built/components/explorer/ExplorePartDetail.svelte';
import HubExplorePartsPage from '../../src/built/pages/HubExplorePartsPage.svelte';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import { parsePartContract } from '../../src/lib/explorer/readPartContractAndMedia';
import { GET } from '../../src/routes/api/explore/screenshot/[file]/+server';

test('parsePartContract extracts inputs, callback outputs, states, and inline alerts', () => {
	const src = `
		<script lang="ts">
			let { open = false, panelOpen = false, route = '/', errorMessage = '', onOpenChange, onSubmit } = $props();
		</script>
		<p role="alert">{errorMessage}</p>
	`;
	const contract = parsePartContract(src);
	expect(contract.inputs).toContain('route');
	expect(contract.outputs).toEqual(['onOpenChange', 'onSubmit']);
	expect(contract.states).toEqual(expect.arrayContaining(['open', 'panelOpen']));
	expect(contract.errors).toEqual(['Inline alert state']);
});

test('readLiveProjectParts populates declared contracts on every built page and component', () => {
	const snapshot = readLiveProjectParts();
	expect(snapshot.pages.length).toBeGreaterThan(0);
	expect(snapshot.components.length).toBeGreaterThan(0);
	for (const part of [...snapshot.pages, ...snapshot.components]) {
		expect(part.contract).toBeDefined();
		expect(Array.isArray(part.contract?.inputs)).toBe(true);
		expect(Array.isArray(part.contract?.outputs)).toBe(true);
	}
	const tasksPage = snapshot.pages.find((p) => p.name === 'HubTasksDuetPage');
	expect(tasksPage?.contract?.inputs).toContain('tasks');
	expect(tasksPage?.contract?.states).toContain('desktopSplit');
});

test('ExplorePartDetail renders contract fields and verified dark screenshots without broken images', () => {
	const withShots = render(ExplorePartDetail, {
		props: {
			part: {
				name: 'HubTasksDuetPage',
				kind: 'page',
				group: 'pages',
				path: 'packages/hub/src/built/pages/HubTasksDuetPage.svelte',
				status: 'Live',
				usedBy: ['HubBuiltTasksDuet'],
				contract: {
					inputs: ['tasks', 'scope'],
					outputs: ['onSelectTask'],
					states: ['desktopSplit'],
					errors: []
				},
				screenshots: {
					desktop: '/api/explore/screenshot/tasks-desktop.png',
					phone: '/api/explore/screenshot/tasks-phone.png'
				}
			}
		}
	}).body;
	expect(withShots).toContain('tasks, scope');
	expect(withShots).toContain('onSelectTask');
	expect(withShots).toContain('/api/explore/screenshot/tasks-desktop.png');
	expect(withShots).toContain('/api/explore/screenshot/tasks-phone.png');

	const withoutShots = render(HubExplorePartsPage, {
		props: {
			initialTab: 'components',
			snapshot: {
				project: 'Harness',
				source: 'live',
				counts: { pages: 0, components: 1, factories: 0, completeFactories: 0 },
				pages: [],
				components: [
					{
						name: 'TaskRow',
						kind: 'component',
						group: 'tasks-duet',
						path: 'packages/hub/src/built/components/tasks-duet/TaskRow.svelte',
						status: 'Live',
						usedBy: ['HubTasksDuetPage']
					}
				],
				factories: []
			}
		}
	}).body;
	expect(withoutShots).not.toContain('<img');
});

test('GET /api/explore/screenshot/[file] rejects invalid paths and returns 404 when missing', async () => {
	const bad = await GET({ params: { file: '../secret.png' } } as never);
	expect(bad.status).toBe(400);

	const missing = await GET({ params: { file: 'does-not-exist.png' } } as never);
	expect(missing.status).toBe(404);
});

test('the hosted catalog and screenshot are private even if owner setup is missing', async () => {
	const { GET: parts } = await import('../../src/routes/api/explore/+server');
	for (const get of [parts, GET]) {
		const event = {
			request: new Request('https://preview.example/api/explore'),
			params: { file: 'tasks-desktop.png' },
			platform: { env: { HARNESS_ENVIRONMENT: 'staging' } }
		};
		const result = await get(event as never);
		expect(result.status).toBe(404);
		expect(result.headers.get('cache-control')).toContain('no-store');
	}
});

const pages = [
	'home',
	'tasks',
	'reminders',
	'agents',
	'computers',
	'projects',
	'plans',
	'prototype',
	'app',
	'vault',
	'settings',
	'signin'
];
const revision = 'a'.repeat(40),
	tree = 'b'.repeat(40);

function catalogFixture(root: string, directory: string) {
	const desktop = readFileSync(join(root, 'design-snapshots/2026-12-18-built/home-desktop.png'));
	const phone = readFileSync(join(root, 'designs/factories/AccountSyncFactory/sheet.png'));
	// Synthetic PNG header fixture for the catalog's IHDR size check.
	const tablet = Buffer.from(desktop);
	tablet.writeUInt32BE(768, 16);
	tablet.writeUInt32BE(1024, 20);
	const images = pages.flatMap((page) =>
		(['desktop', 'phone', 'tablet'] as const).map((viewport) => {
			const file = page + '-' + viewport + '.png';
			const data = { desktop, phone, tablet }[viewport];
			writeFileSync(join(directory, file), data);
			return {
				page,
				viewport,
				file,
				width: data.readUInt32BE(16),
				height: data.readUInt32BE(20),
				bytes: data.length,
				sha256: createHash('sha256').update(data).digest('hex')
			};
		})
	);
	return { version: 1, revision, tree, fixtureSha256: 'c'.repeat(64), images };
}

test('workspace catalog requires three verified images of the current twelve Hub pages', () => {
	const directory = mkdtempSync(join(tmpdir(), 'hub-catalog-'));
	try {
		const root = resolve(import.meta.dirname, '../../../..');
		const manifest = catalogFixture(root, directory);
		const publish = (value: unknown) => {
			writeFileSync(join(directory, 'manifest.json'), JSON.stringify(value));
			const images: Record<string, string> = {};
			const snapshot = readLiveProjectParts(root, 'Harness', { directory, revision, tree, images });
			return { snapshot, images };
		};
		const { snapshot, images } = publish(manifest);
		checkInventory(snapshot);
		expect
			.soft(snapshot.components.find((c) => c.name === 'PrototypeCanvas')?.usedBy)
			.toContain('PrototypePage');
		expect
			.soft(snapshot.factories.find((c) => c.name === 'NotificationsFactory')?.usedBy)
			.toContain('NotificationList');
		expect
			.soft(snapshot.factories.find((c) => c.name === 'NotificationsServerFactory')?.usedBy)
			.toContain('/api/push');
		expect(Object.keys(images)).toHaveLength(36);
		expect(snapshot.pages.every((page) => page.screenshots?.tablet?.endsWith('-tablet.png'))).toBe(
			true
		);
		for (const bad of [
			{ revision: tree },
			{ tree: revision },
			{ images: manifest.images.slice(1) },
			{ fixtureSha256: '' }
		]) {
			expect(() => publish({ ...manifest, ...bad })).toThrow();
		}
		const [first, ...others] = manifest.images;
		for (const bad of [
			{ file: '../home-desktop.png' },
			{ bytes: 0 },
			{ sha256: manifest.fixtureSha256 },
			{ width: 400 },
			{ page: 'tasks' }
		]) {
			expect(() => publish({ ...manifest, images: [{ ...first, ...bad }, ...others] })).toThrow();
		}
		const path = join(directory, first.file);
		rmSync(path);
		symlinkSync(join(directory, 'tasks-desktop.png'), path);
		expect(() => publish(manifest)).toThrow();
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

function checkInventory(snapshot: ReturnType<typeof readLiveProjectParts>) {
	expect(snapshot.counts.components, 'Current Hub component count').toBe(42);
	expect(snapshot.components.some((part) => part.name === 'FeedbackButton')).toBe(false);
	expect(snapshot.counts.factories).toBe(51);
	expect(snapshot.components.find((p) => p.name === 'AppShell')?.path).toContain('hub-home/');
	expect(
		snapshot.components.find((p) => p.name === 'TaskCard')?.contract?.inputs.length
	).toBeGreaterThan(0);
	expect(
		snapshot.factories.find((p) => p.name === 'SignInServerFactory')?.contract?.outputs
	).toContain('session');
	expect(snapshot.factories.some((p) => p.name === 'FactoryBuildFactory')).toBe(false);
	expect(snapshot.counts.pages, 'Current Hub page count').toBe(12);
	const pages =
		'Agents App Computers Home Plans Projects Prototype Schedules Settings SignIn Tasks Vault';
	expect(snapshot.pages.map((p) => p.name).sort()).toEqual(pages.split(' ').map((p) => p + 'Page'));
	expect(snapshot.components.filter((p) => p.status !== 'Source').map((p) => p.name)).toEqual([]);
	expect(snapshot.components.find((p) => p.name === 'SpeakButton')?.usedBy).toContain(
		'HubHomeComposer'
	);
	expect(snapshot.components.find((p) => p.name === 'LoadMeter')?.usedBy).toContain(
		'HubComputersPage'
	);
	expect(
		snapshot.pages.every(
			(p) =>
				p.captures?.length === 3 &&
				(p.name === 'ComputersPage'
					? p.path.endsWith('/HubComputersPage.svelte')
					: !p.path.includes('/built/'))
		)
	).toBe(true);
}
