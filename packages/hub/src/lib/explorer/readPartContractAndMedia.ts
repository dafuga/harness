import { resolveFactoryConsumers, isWiredFactory } from './readFactoryMetadata';
import type contracts from '$reports/lib/projects-sessions/hub-home/hubContracts.json';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type {
	WorkspaceGallery,
	ExplorerFactorySummary as Spec,
	ExplorerUiPartSummary as Ui
} from './readLiveProjectParts.types';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExplorerPartContract, ExplorerPartScreenshots } from './readLiveProjectParts.types';

const PAGE_SCREENSHOT_SLUGS: Record<string, string> = {
	HubHomePage: 'home',
	HubTasksDuetPage: 'tasks',
	HubProjectOverviewPage: 'projects',
	HubProjectFactoriesPage: 'factories',
	HubExplorePartsPage: 'explore',
	HubAgentsPage: 'agents',
	HubPlansPage: 'plans',
	HubSettingsPage: 'settings',
	HubVaultPage: 'vault'
};

const STATE_PROP_NAMES = new Set([
	'open',
	'panelOpen',
	'sampleMode',
	'desktopSplit',
	'splitWorkPersonal',
	'scope',
	'initialTab',
	'status',
	'loading',
	'disabled'
]);

function extractPropNames(source: string): string[] {
	const match = source.match(/let\s*\{([\s\S]*?)\}\s*(?::[\s\S]*?)?=\s*\$props\(/);
	if (!match) return [];
	const names: string[] = [];
	for (const raw of match[1].split(',')) {
		const token = raw
			.trim()
			.replace(/^\/\/.*$/gm, '')
			.trim();
		if (!token) continue;
		const idMatch = token.match(/^([A-Za-z_]\w*)/);
		if (idMatch) names.push(idMatch[1]);
	}
	return names;
}

/** @pure Extracts declared inputs, callback outputs, states, and error surfaces from Svelte source. */
export function parsePartContract(source: string): ExplorerPartContract {
	const props = extractPropNames(source);
	const outputs = props.filter((p) => /^on[A-Z]/.test(p));
	const inputs = props.filter((p) => !/^on[A-Z]/.test(p));
	const states = props.filter((p) => STATE_PROP_NAMES.has(p));
	const errors: string[] = [];
	if (props.includes('errorMessage') || /role=["']alert["']/.test(source)) {
		errors.push('Inline alert state');
	}
	if (/empty/i.test(source) && /\{:else\}/.test(source)) {
		states.push('empty');
	}
	return {
		inputs,
		outputs,
		states: [...new Set(states)],
		errors
	};
}

/** Resolves verified dark-mode screenshot URLs when files exist on disk. */
export function resolvePartScreenshots(
	root: string,
	name: string
): ExplorerPartScreenshots | undefined {
	const slug = PAGE_SCREENSHOT_SLUGS[name];
	if (!slug) return undefined;
	const snapDir = join(root, 'design-snapshots', '2026-12-18-built');
	const shots: ExplorerPartScreenshots = {};
	for (const viewport of viewports) {
		const file = slug + '-' + viewport + '.png';
		if (existsSync(join(snapDir, file))) shots[viewport] = '/api/explore/screenshot/' + file;
	}
	return Object.keys(shots).length ? shots : undefined;
}

const dimensions = { desktop: [1440, 900], phone: [390, 844], tablet: [768, 1024] } as const;
const viewports = ['desktop', 'phone', 'tablet'] as const;
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const commit = z.string().regex(/^[a-f0-9]{40}$/);
const capture = z.object({
	page: z.string(),
	viewport: z.enum(viewports),
	file: z.string(),
	width: z.number(),
	height: z.number(),
	bytes: z.number().int().positive().max(4_000_000),
	sha256: digest
});
const manifest = z.object({
	version: z.literal(1),
	revision: commit,
	tree: commit,
	fixtureSha256: digest,
	images: z.array(capture)
});

function regularFile(path: string, limit: number) {
	const info = lstatSync(path);
	if (!info.isFile() || info.size > limit) throw new Error('Invalid catalog file');
	return readFileSync(path);
}

function verifiedImage(directory: string, image: z.infer<typeof capture>) {
	const [width, height] = dimensions[image.viewport];
	const expected = image.page + '-' + image.viewport + '.png';
	if (image.file !== expected || image.width !== width || image.height !== height)
		throw new Error('Incorrect Hub viewport');
	const data = regularFile(join(directory, expected), image.bytes);
	if (
		data.length !== image.bytes ||
		createHash('sha256').update(data).digest('hex') !== image.sha256
	)
		throw new Error('Hub image changed');
	if (
		data.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
		data.readUInt32BE(16) !== width ||
		data.readUInt32BE(20) !== height
	)
		throw new Error('Incorrect Hub image dimensions');
	return data.toString('base64');
}

export function workspaceCaptures(input: WorkspaceGallery) {
	const pages = Object.keys(workspacePaths);
	const raw = regularFile(join(input.directory, 'manifest.json'), 128_000);
	const bundle = manifest.parse(JSON.parse(raw.toString('utf8')));
	if (bundle.revision !== input.revision || bundle.tree !== input.tree)
		throw new Error('Hub gallery belongs to a different revision');
	if (bundle.images.length !== pages.length * viewports.length)
		throw new Error('Incomplete Hub gallery');
	const images: Record<string, string> = {};
	const state = 'Build ' + bundle.revision.slice(0, 12);
	const sets = pages.map((page) => {
		const screenshots: ExplorerPartScreenshots = {};
		const captures = viewports.map((viewport) => {
			const row = bundle.images.find((img) => img.page === page && img.viewport === viewport);
			if (!row) throw new Error('Missing Hub capture for ' + page + ' ' + viewport);
			images[row.file] = verifiedImage(input.directory, row);
			const path = '/api/explore/screenshot/' + row.file;
			screenshots[viewport] = path;
			return { viewport, path, state, bytes: row.bytes, sha256: row.sha256 };
		});
		return { captures, screenshots };
	});
	Object.assign(input.images, images);
	return sets;
}

export const designPath = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
const shared = 'packages/reports/src/components/projects-sessions/hub-home/';
const hub = 'packages/hub/src/components/';
// Platforms is a nested Projects tab. The gallery manifest indexes standalone routes.
const workspacePaths = {
	home: shared + 'HomePage',
	tasks: hub + 'projects-sessions/TasksPage',
	reminders: hub + 'projects-sessions/SchedulesPage',
	agents: shared + 'AgentsPage',
	computers: 'packages/hub/src/built/pages/HubComputersPage',
	projects: shared + 'ProjectsPage',
	platforms: shared + 'PlatformsPage',
	plans: shared + 'PlansPage',
	prototype: shared + 'PrototypePage',
	app: shared + 'AppPage',
	vault: shared + 'VaultPage',
	settings: shared + 'SettingsPage',
	signin: hub + 'accounts-access/SignInPage'
} satisfies Record<keyof typeof contracts.pages, string>;
export function workspaceFiles(root: string) {
	const keys = Object.keys(workspacePaths) as (keyof typeof workspacePaths)[];
	return keys.map((key) => join(root, workspacePaths[key] + '.svelte'));
}

// The contract defines membership. A declaration alone cannot attest to a working implementation.
export function workspaceInventory(ui: Ui[], specs: Spec[], design: typeof contracts) {
	const components: Ui[] = [];
	const factories: Spec[] = [];
	for (const { id: name, description: summary, contract } of Object.values(design.contracts)) {
		if (name.endsWith('Factory')) {
			factories.push({
				group: 'hub-operations',
				status: isWiredFactory(name) ? 'Complete' : 'Contract',
				stepCount: 0,
				usedBy: resolveFactoryConsumers(name, 'hub-operations'),
				...specs.find((row) => row.name === name),
				name,
				summary,
				contract
			});
			continue;
		}
		const source = ui.find((row) => row.name === name);
		components.push({
			kind: 'component',
			path: designPath,
			usedBy: [],
			...source,
			group: source?.group ?? 'shared',
			name,
			contract,
			status: source ? 'Source' : 'Contract'
		});
	}
	return { components, factories };
}
