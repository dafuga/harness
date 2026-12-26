import { createHash } from 'node:crypto';
import { expect } from '../../../../test/support/browserTest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { hubHomeFixture } from './hub-home-fixture';
import { homeClock } from './hub-home-fixture-data';
import { ada } from './hosted-fixture';
import contracts from '../../../reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };
import type { Page } from '@playwright/test';
import type { Capture } from './hub-catalog-fixture.types';
export const componentNames = Object.keys(contracts.contracts).filter(
	(name) => !name.endsWith('Factory')
);
export const account = {
	currentDeviceId: 'Phone',
	devices: ['Phone', 'Laptop'].map((name) => ({
		id: name,
		name,
		lastSeenAt: new Date(homeClock).toISOString()
	}))
};
export const reminder = {
	itemId: 'demo',
	title: 'Review the sample release',
	project: 'Atlas',
	group: 'work' as const,
	at: new Date(homeClock + 3600000).toISOString(),
	updatedAt: new Date(homeClock).toISOString(),
	repeats: null
};

export async function fixture(
	page: Page,
	baseURL: string,
	mode: Parameters<typeof hubHomeFixture>[1] = 'default'
) {
	// The browser server matches a pattern itself. A callback would send every Hub request
	// through the test, and each one is recorded as a test step.
	const hub = new URL(baseURL).origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	await page.route(new RegExp('^(?!' + hub + '/)'), (route) => route.abort());
	await page.routeWebSocket(/.*/, (socket) => {
		if (new URL(socket.url()).host === new URL(baseURL).host) socket.connectToServer();
		else return socket.close();
	});
	await chooseTheme(page, 'dark');
	const { state, snapshot } = await hubHomeFixture(page, mode);
	await deviceFixtures(page);
	await page.route(
		/\/api\/hub-home\?page=(?:app|platforms|projects)&operation=apps&arg\.project=[\w-]+$/,
		(route) =>
			route.fulfill({
				json: {
					projectId: new URL(route.request().url()).searchParams.get('arg.project'),
					revision: 'sample',
					environmentsInOrder: [
						{
							order: 0,
							environment: 'staging',
							address: 'https://staging.example.test/',
							version: 'v1.0',
							health: 'asleep',
							live: false,
							asleep: true,
							secureBrowser: true
						}
					]
				}
			})
	);
	await page.route(
		/\/api\/hub-home\?page=(?:app|platforms|projects)&operation=comments&arg\.project=[\w-]+&/,
		(route) => route.fulfill({ json: { comments: [], replies: [] } })
	);
	state.actor = ada;
	if (mode === 'default') snapshot.reminders = [reminder];
	// Work badges decorate cards. The decorated card must still open its original review.
	Object.assign(snapshot, {
		projectDirectory: [
			{
				name: 'harness',
				state: 'quiet',
				needsYou: 0,
				partWork: [{ id: 'HomePage', queued: 1, running: 0 }]
			}
		]
	});
	return { state, snapshot };
}

export async function publishHome(
	page: Page,
	home: Capture,
	previous: Capture[],
	directory: string
) {
	const path = '/api/explore/screenshot/' + home.file;
	const body = readFileSync(join(directory, home.file));
	await page.route('**' + path, (route) => route.fulfill({ contentType: 'image/png', body }));
	previous.push(home);
	const captures = previous.map((image) => ({
		...image,
		state: 'Default',
		path: '/api/explore/screenshot/' + image.file
	}));
	const row = {
		name: 'HomePage',
		kind: 'page',
		status: 'verified',
		usedBy: [],
		summary: 'Home dashboard',
		screenshots: Object.fromEntries(captures.map((image) => [image.viewport, image.path])),
		captures
	};
	const source = (name: string, kind: string) => ({
		name,
		kind,
		status: 'Source',
		usedBy: [],
		summary: ''
	});
	const pages = Object.values(contracts.pages).map(({ name }) =>
		name === 'Home' ? row : source(name.replace('Sign-in', 'SignIn') + 'Page', 'page')
	);
	const names = Object.keys(contracts.contracts);
	const components = componentNames.map((name) => source(name, 'component'));
	const factories = names
		.filter((name) => name.endsWith('Factory'))
		.map((name) => source(name, 'factory'));
	await page.route(/\/api\/hub-home\?page=projects&operation=explore$/, (route) =>
		route.fulfill({ json: { pages, components, factories } })
	);
}

async function deviceFixtures(page: Page) {
	await page.route(/\/api\/hub-home\?page=settings&operation=devices$/, (route) =>
		route.fulfill({ json: account })
	);
	await page.route(/\/api\/hub-home\?page=computers&operation=computers$/, (route) =>
		route.fulfill({
			json: {
				ok: true,
				computers: [
					{
						id: 'work-mac',
						project: 'harness',
						status: 'online',
						mode: 'active',
						revision: 1,
						online: true,
						lastSeenAt: homeClock,
						load: { cpu: 34, memory: 49, disk: 51 },
						activeAgents: 1,
						activeTests: 0,
						testSlots: { used: 0, limit: 2 },
						testParts: [],
						timersOwned: []
					}
				]
			}
		})
	);
}

const html = '<!doctype html><button onclick="this.textContent=\'Playing\'">Play</button>';
const revision = createHash('sha256').update(html).digest('hex');
const project = { project: 'elan', name: 'Élan', revision };
export async function importedProject(page: Page, comment: string) {
	await hubHomeFixture(page, 'default');
	const messages: {
		id: string;
		threadId: string;
		revision: string;
		text: string;
		at: string;
	}[] = [];
	await page.route(
		/\/api\/hub-home\?page=prototype&operation=(?:imports|importComment)(?:&|$)/,
		async (route) => {
			const req = route.request();
			if (req.method() === 'POST') {
				const body = req.postDataJSON();
				expect(body).toMatchObject({
					action: 'comment',
					project: 'elan',
					revision,
					text: comment
				});
				messages.push({
					id: body.requestId,
					threadId: body.requestId,
					revision,
					text: body.text,
					at: new Date().toISOString()
				});
				return route.fulfill({ json: { ok: true } });
			}
			return route.fulfill({
				json: new URL(req.url()).searchParams.has('q.project')
					? { ...project, html, messages }
					: { projects: [project] }
			});
		}
	);
	return messages;
}
