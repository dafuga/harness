import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '../../../../test/support/browserTest';
import { hostedData } from '../e2e/hosted-fixture';
import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

const CROPS_DIR = resolve(
	import.meta.dirname,
	'../../../../output/build-plans/prototypes/harness-hub/reference-crops'
);

const PROJECT_NAMES = ['BuildFlexity', 'Harbor', 'Nudge', 'RNG', 'Boating', 'Email Router'];

const PAGE_ENTRIES = [
	['TasksPage', 'Tasks', 'page-TasksPage-default-desktop.png', 2],
	['ProjectsPage', 'Projects', 'page-ProjectsPage-default-desktop.png', 2],
	['SchedulesPage', 'Schedules', 'page-SchedulesPage-default-desktop.png', 1],
	['HomePage', 'Home', 'page-HomePage-default-desktop.png', 1],
	['VaultPage', 'Vault', 'page-VaultPage-default-desktop.png', 1],
	['SettingsPage', 'Settings', 'page-SettingsPage-default-desktop.png', 1],
	['AgentsPage', 'Agents', 'page-AgentsPage-default-desktop.png', 0],
	['HubComputersPage', 'Computers', 'page-HubComputersPage-default-desktop.png', 0],
	['PlansPage', 'Plans', 'page-PlansPage-default-desktop.png', 0],
	['PlatformsPage', 'Platforms', 'page-PlatformsPage-default-desktop.png', 0],
	['PrototypePage', 'Prototype', 'page-PrototypePage-default-desktop.png', 0],
	['AppPage', 'App', 'page-AppPage-default-desktop.png', 0],
	['SignInPage', 'Sign-in', 'page-SignInPage-default-desktop.png', 0]
] as const;

const OPEN_BRANCHES = [
	{
		branch: 'hub/parts-history',
		partsChanged: 9,
		lastTestedSha: '6ed8e66',
		testingNow: true,
		notTested: 0,
		prNumber: 1631
	},
	{
		branch: 'hub/prototype-page',
		partsChanged: 1,
		lastTestedSha: 'b4846b2',
		notTested: 1,
		commitsBehind: 1,
		prNumber: 1624
	},
	{
		branch: 'hub/task-card-computer',
		partsChanged: 1,
		lastTestedSha: 'fcdcdbc',
		notTested: 1,
		commitsBehind: 2,
		prNumber: 1618
	},
	{
		branch: 'hub/prototype-canvas',
		partsChanged: 1,
		lastTestedSha: '540c73c',
		notTested: 1,
		commitsBehind: 2,
		prNumber: 1615
	},
	...Array.from({ length: 14 }, (_, i) => ({
		branch: `hub/part-update-${i + 1}`,
		partsChanged: 1,
		lastTestedSha: `a${String(i + 10).padStart(6, '0')}`,
		notTested: i < 9 ? 1 : 0,
		commitsBehind: i < 9 ? 1 : 0,
		prNumber: 1600 - i
	}))
];

function exploreSnapshot() {
	const pages = PAGE_ENTRIES.map(([name, summary, cropFile]) => {
		const slug = name.toLowerCase();
		const path = `/api/explore/screenshot/${slug}.png`;
		const bytes = readFileSync(join(CROPS_DIR, cropFile));
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		return {
			name,
			kind: 'page',
			status: 'verified',
			usedBy: [],
			summary,
			screenshots: { desktop: path },
			captures: [
				{
					file: `${slug}.png`,
					viewport: 'desktop',
					bytes: bytes.length,
					sha256,
					state: 'Default',
					path
				}
			]
		};
	});
	const components = Array.from({ length: 61 }, (_, i) => ({
		name: `Component${i + 1}`,
		kind: 'component',
		status: 'Source',
		usedBy: [],
		summary: ''
	}));
	const factories = Array.from({ length: 56 }, (_, i) => ({
		name: `Factory${i + 1}Factory`,
		kind: 'factory',
		status: 'Source',
		usedBy: [],
		summary: ''
	}));
	return { pages, components, factories };
}

function builtStatusResponse() {
	return {
		project: 'harness',
		commit: '6ed8e66',
		branch: 'main',
		totalParts: 126,
		builtParts: 58,
		connectedParts: 58,
		notConnectedParts: 0,
		percentBuilt: 46,
		matchPercent: 76,
		comparisonStatus: 'compared',
		comparisonNote: null,
		parts: [],
		branches: OPEN_BRANCHES
	};
}

export async function applyProjectsFixture(page: Page, snapshot: OwnerHomeSnapshot, mode: string) {
	await page.route('**/api/explore/history/**', (route) => {
		const part = new URL(route.request().url()).pathname.split('/').pop() ?? 'HomePage';
		return route.fulfill({
			json: {
				part,
				currentCommit: null,
				state: 'latest',
				branch: 'main',
				pr: null,
				behindMain: 0,
				nearestOnMain: null,
				commits: []
			}
		});
	});
	if (mode === 'empty') {
		snapshot.projectDirectory = [];
		await page.route('**/api/projects', (route) => route.fulfill({ json: [] }));
		await page.route('**/api/explore', (route) =>
			route.fulfill({ json: { pages: [], components: [], factories: [] } })
		);
		await page.route('**/api/explore/built/*', (route) => route.fulfill({ json: { parts: [] } }));
		return;
	}
	if (mode === 'loading') {
		const hang = new Promise<void>(() => {});
		await page.route('**/api/projects', async () => {
			await hang;
		});
		await page.route('**/api/explore', async () => {
			await hang;
		});
		return;
	}
	if (mode === 'unavailable') {
		await page.route('**/api/projects', (route) => route.fulfill({ json: null }));
		await page.route('**/api/explore', (route) => route.fulfill({ json: null }));
		return;
	}
	const baseProject = hostedData().projects[0];
	await page.route('**/api/projects', (route) =>
		route.fulfill({
			json: PROJECT_NAMES.map((name, idx) => ({
				...baseProject,
				id: `80000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
				name,
				sourceRepository: {
					...baseProject.sourceRepository,
					name: name.toLowerCase().replaceAll(' ', '-')
				}
			}))
		})
	);
	snapshot.projectDirectory = [
		{
			name: 'harness',
			state: 'active',
			needsYou: 2,
			partWork: PAGE_ENTRIES.filter(([, , , queued]) => queued > 0).map(([id, , , queued]) => ({
				id,
				queued,
				running: 0
			}))
		}
	];
	for (const [name, , cropFile] of PAGE_ENTRIES) {
		const body = readFileSync(join(CROPS_DIR, cropFile));
		await page.route(`**/api/explore/screenshot/${name.toLowerCase()}.png`, (route) =>
			route.fulfill({ contentType: 'image/png', body })
		);
	}
	await page.route('**/api/explore', (route) => route.fulfill({ json: exploreSnapshot() }));
	await page.route('**/api/explore/built/harness*', (route) =>
		route.fulfill({ json: builtStatusResponse() })
	);
}
