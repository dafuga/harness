import accessRules from '../../../../designs/page-access.json' with { type: 'json' };
import { needCards, planArtifacts, showColumn } from './hub-home-click-through';
import type { Page } from '@playwright/test';
import { expect } from '../../../../test/support/browserTest';
import {
	hostedFixture,
	ada,
	atlas,
	hostedData,
	disableCollaboration,
	waitForHubStatus
} from './hosted-fixture';
import { homeClock, homeData, mockup } from './hub-home-fixture-data';
import type { FixtureProject, HomeFixtureState } from './hub-home-fixture.types';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { fit, liveWorkspaceFixture, openTasks, workspacePage } from './hub-workspace-fixture';

export { fit };

function projectId(index: number) {
	return index === 0 ? atlas : `70000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

async function projectFixture(page: Page, projects: FixtureProject[], held?: Promise<void>) {
	const source = hostedData().projects[0];
	await page.route(
		/\/api\/(?:projects$|hub-home\?page=(?:home|projects)&resource=projectList$)/,
		async (route) => {
			await held;
			return route.fulfill({
				json: projects.map((project, index) => ({
					...source,
					id: projectId(index),
					name: project.name,
					sourceRepository: {
						...source.sourceRepository,
						name: project.name.toLowerCase().replaceAll(' ', '-')
					}
				}))
			});
		}
	);
	await page.route(
		/\/api\/(?:projects\/[^/]+\/snapshot$|hub-home\?page=(?:home|projects)&resource=projectSnapshot&projectId=)/,
		(route) => {
			const project = projects.find((_, index) => route.request().url().includes(projectId(index)));
			if (!project) return route.fulfill({ json: { commits: [], entities: [] } });
			const entities = [
				...Array.from({ length: project.pages }, (_, index) => ({
					id: `${index % project.apps === 0 ? 'hub' : `app-${index % project.apps}`}.page.${index}`,
					category: 'pages',
					title: ['Home', 'Projects', 'Project overview'][index] ?? `Page ${index + 1}`
				})),
				...Array.from({ length: project.components }, (_, index) => ({
					id: `${index % project.apps === 0 ? 'hub' : `app-${index % project.apps}`}.component.${index}`,
					category: 'components',
					title: ['AgentCard', 'PlanCard', 'QuotaBar'][index] ?? `Component ${index + 1}`
				}))
			];
			const commits = [
				{
					hash: project.hash.padEnd(40, '0'),
					subject: project.change,
					authoredAt: new Date(homeClock - 3600000).toISOString()
				}
			];
			return route.fulfill({
				json: {
					project: { name: project.name },
					revision: { branch: 'main', commit: 'a'.repeat(40) },
					entities,
					commits
				}
			});
		}
	);
}

export async function hubHomeFixture(
	page: Page,
	mode: HomeFixtureState,
	{ live = false, outgoingDrafts = false, freezeTime = true } = {}
) {
	const state = await hostedFixture(page, { actor: { ...ada, name: 'Daniel' } });
	await liveWorkspaceFixture(page);
	await page.route(
		/\/api\/(?:account\/devices|hub-home\?page=settings&operation=devices)$/,
		(route) => route.fulfill({ json: { currentDeviceId: null, devices: [] } })
	);
	await page.route(
		/\/api\/(?:remote\/hosts\?linked=1|hub-home\?page=settings&operation=linked&q.linked=1)$/,
		(route) => route.fulfill({ json: { computers: [] } })
	);
	await page.route('**/downloads/Harness-mac-arm64.zip', (route) =>
		route.fulfill({ status: 200, contentType: 'text/html', body: '' })
	);
	if (freezeTime) await page.clock.setFixedTime(homeClock);
	const data = mockup(mode);
	const snapshot = homeData(data);
	await planArtifacts(page, snapshot.plans[0]);
	if (mode === 'busy')
		snapshot.providers.routinesReadAt = new Date(homeClock - 10_800_000).toISOString();
	if (mode === 'empty') snapshot.providers.quota = null;
	let release = () => {};
	let released = false;
	const pending = new Promise<void>((resolve) => {
		release = () => {
			released = true;
			resolve();
		};
	});
	const sent: unknown[] = [];
	const controlled = new Set<string>();
	await page.route(
		/\/api\/hub-home(?:\/agents|\?page=\w+&operation=(?:control|releaseControl))$/,
		async (route) => {
			const { id } = route.request().postDataJSON() as { id: string };
			if (route.request().method() === 'POST') controlled.add(id);
			else controlled.delete(id);
			await route.fulfill({ json: { controlled: [...controlled] } });
		}
	);
	await projectFixture(page, data.projects, mode === 'loading' ? pending : undefined);
	await page.route(/\/api\/hub-home(?:\?|$)/, async (route) => {
		const params = new URL(route.request().url()).searchParams;
		if (params.has('resource') || params.has('operation')) return route.fallback();
		const pageId = params.get('page') ?? 'home';
		const fields = accessRules.pages[pageId as keyof typeof accessRules.pages]?.read ?? [];
		if (mode === 'loading') await pending;
		const granted = state.signedIn && state.actor.id === ada.id;
		await route.fulfill({
			json: {
				granted,
				...(granted && { actorId: state.actor.id, page: pageId, fields }),
				snapshot: granted && (mode !== 'unavailable' || released) ? snapshot : null,
				controlled: [...controlled],
				live,
				outgoingDrafts: granted && outgoingDrafts
			}
		});
	});
	await page.route(
		/\/api\/hub-home(?:\/chat(?:\?|$)|\?page=\w+&operation=chat(?:Receipt)?(?:&|$))/,
		async (route) => {
			if (route.request().method() === 'POST') {
				const message = route.request().postDataJSON();
				sent.push(message);
				return route.fulfill({ status: 202, json: { id: message.id, status: 'queued' } });
			}
			const params = new URL(route.request().url()).searchParams;
			const id = params.get('q.id') ?? params.get('id');
			return route.fulfill({ json: { id, status: 'sent' } });
		}
	);
	return { release, sent, state, snapshot, controlled };
}

export async function unavailableHome(
	{
		page,
		baseURL,
		browserErrors
	}: {
		page: Page;
		baseURL?: string;
		browserErrors: Parameters<typeof disableCollaboration>[1];
	},
	fixture: Awaited<ReturnType<typeof hubHomeFixture>>,
	capture: (screen: string) => Promise<void>
) {
	const disabled = /\/api\/hub-home\?page=(?:home|projects)&resource=projectList$/;
	for (const name of ['home', 'projects'])
		browserErrors.expectError({
			type: 'console',
			message:
				'Failed to load resource: the server responded with a status of 503 (Service Unavailable)',
			source: new URL('/api/hub-home?page=' + name + '&resource=projectList', baseURL!).href,
			reason: 'Shared collaboration is intentionally disabled in this setup state.'
		});
	await page.route(disabled, (route) =>
		route.fulfill({ status: 503, json: { error: 'collaboration-disabled' } })
	);
	await Promise.all([
		waitForHubStatus(page, '/api/hub-home', 503),
		waitForHubStatus(page, '/api/hub-home', 200),
		page.goto('/')
	]);
	await capture('root');
	await openTasks(page);
	await fit(page, page.viewportSize()!.width);
	await capture('tasks');
	const notice = page.getByRole('status').filter({ hasText: 'same Google account' });
	await expect(notice).toContainText('Connect your Mac');
	await expect(page.getByRole('link', { name: 'Connect a computer' })).toHaveAttribute(
		'href',
		'/downloads/Harness-mac-arm64.zip'
	);
	await workspacePage(page, 'Projects');
	const projects = page.getByRole('region', { name: 'Projects', exact: true });
	await expect(projects.getByText('Shared projects unavailable.')).toBeVisible();
	await capture('projects');
	fixture.release();
	await page.unroute(disabled);
	await Promise.all([
		page.waitForResponse((response) => disabled.test(response.url()) && response.status() === 200),
		page.goto('/projects')
	]);
	await expect(projects.getByText('Shared projects unavailable.')).toHaveCount(0);
	await expect(projects.getByRole('group', { name: 'Choose a project' })).toBeVisible();
	await capture('projects-recovered');
}

export const needsYouSizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 820, height: 1180 },
	phone: { width: 390, height: 844 }
};

export async function needsYouHome(
	page: Page,
	size: keyof typeof needsYouSizes,
	change: 'two-asks' | 'no-choices',
	live = false
) {
	await page.setViewportSize(needsYouSizes[size]);
	await chooseTheme(page, size === 'tablet' ? 'light' : 'dark');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, 'default', { live });
	const [chief] = fixture.snapshot.agents;
	if (change === 'two-asks')
		fixture.snapshot.agents.push({
			...chief,
			id: 'harbor',
			name: 'harbor',
			itemId: 'item-harbor',
			question: 'Ship harbor?',
			confirm: undefined,
			messages: [],
			options: [
				{ label: 'Ship harbor now', effect: 'Merges and releases.', recommended: true },
				{ label: 'Hold harbor', effect: 'Waits a day.' }
			]
		});
	else
		for (const agent of fixture.snapshot.agents) {
			delete agent.options;
			delete agent.confirm;
		}
	await page.goto('/?page=tasks');
	await showColumn(page, 'Needs you');
	await expect(needCards(page)).toHaveCount(change === 'two-asks' ? 2 : 0);
	return fixture;
}
