// BEFORE/AFTER pictures of every Hub page with mock data (tracker 5cptzp).
// Not committed: run-pictures.sh copies it into packages/hub/tests/e2e for one run and removes it.
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { stringify } from 'devalue';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { listProjectPlatforms } from '../../src/lib/factories/PlatformsServerFactory';
import definitions from '../../../../designs/page-views.json' with { type: 'json' };
import { fixture, importedProject, publishHome } from './hub-catalog-fixture';
import { boardAnswer, boardClock } from './hub-home-board-fixture';
import { ada, hostedFixture } from './hosted-fixture';
import { publicKey } from './hub-web-push-fixture';
import { handoff } from './hosted-native';
import { chooseTheme } from '../../../../test/support/chooseTheme';

const dir = process.env.HUB_SHOTS!;
mkdirSync(dir + '/.mock', { recursive: true });
const sizes = { '1440': { width: 1440, height: 900 }, '390': { width: 390, height: 844 } };
type Mode = 'default' | 'board' | 'empty' | 'loading' | 'unavailable';
type Shot = { page: string; state?: string; mode?: Mode; url?: string; ready?: (p: Page) => unknown; steps?: (p: Page) => Promise<unknown>; setup?: (p: Page) => Promise<unknown>; own?: boolean; noReminders?: boolean };

const btn = (p: Page, name: string | RegExp, exact = true) => p.getByRole('button', typeof name === 'string' ? { name, exact } : { name }).filter({ visible: true }).first();
const tap = (p: Page, name: string | RegExp, exact = true) => btn(p, name, exact).click();
const shell = (p: Page, slug: string) => p.locator('.hs-shell[data-page="' + slug + '"]');
const reviewTitle = 'Review the sample release';

async function projects(p: Page) {
	// A fixed local picture stands in for the published Home capture, so AFTER runs are comparable.
	const file = 'mock-home.png';
	copyFileSync('static/icons/harness-512.png', dir + '/.mock/' + file);
	await publishHome(p, { file, viewport: 'desktop', sha256: createHash('sha256').update(file).digest('hex'), bytes: statSync(dir + '/.mock/' + file).size }, [], dir + '/.mock');
	const projection = listProjectPlatforms({ projectId: 'harness', revision: 'sample' });
	if (!projection.ok) throw Error(projection.message);
	await p.route(/\/api\/hub-home\?page=platforms&operation=platforms&arg\.project=harness$/, (r) => r.fulfill({ json: projection.data }));
	await p.route(/\/api\/hub-home\?page=prototype&operation=imports$/, (r) => r.fulfill({ json: { projects: [] } }));
}
/** A page made from JSON gets its first data from the server, which has no session here: answer that load. */
async function jsonPage(p: Page, slug: string, data: object) {
	await p.route('**/__data.json?**', (r) => {
		const initial = { page: slug, status: { actor: ada, configured: true, clientId: null }, home: { granted: true, actorId: ada.id, page: slug, fields: [], snapshot: null, controlled: [], live: false, outgoingDrafts: false } };
		const node = { type: 'data', data: JSON.parse(stringify({ initial, view: { page: slug, actor: ada.id, data } })), uses: { search_params: ['page'], url: 1 } };
		return r.fulfill({ json: { type: 'data', nodes: [node, null] } });
	});
	await p.goto('/?page=home');
	await expect(shell(p, 'home')).toBeVisible();
	await p.evaluate((href) => { const a = document.createElement('a'); a.href = href; document.body.append(a); a.click(); a.remove(); }, '/?page=' + slug);
	await expect(p.locator('.generated-view[data-page="' + slug + '"][aria-busy="false"]')).toBeVisible();
}
const part = async (p: Page) => { await p.getByText('Home Page', { exact: true }).first().click(); await expect(p.getByRole('dialog', { name: 'Home Page' })).toBeVisible(); };
const tab = (name: string) => (p: Page) => p.getByRole('group', { name: 'Project sections' }).getByRole('button', { name, exact: true }).click();
const harness = (p: Page) => tap(p, 'Harness · Shared');

const shots: Shot[] = [
	{ page: 'home' },
	{ page: 'home', state: 'board', mode: 'board' },
	{ page: 'home', state: 'empty', mode: 'empty' },
	{ page: 'home', state: 'loading', mode: 'loading' },
	{ page: 'home', state: 'unavailable', mode: 'unavailable' },
	{ page: 'home', state: 'answer', steps: (p) => tap(p, 'Choose') },
	{ page: 'shell', state: 'search', url: '/', steps: (p) => tap(p, /^Search/) },
	{ page: 'shell', state: 'quota', url: '/', steps: (p) => tap(p, /^Quota/) },
	{ page: 'shell', state: 'profile', url: '/', steps: (p) => tap(p, /, profile$/) },
	{ page: 'shell', state: 'notifications', url: '/', steps: (p) => tap(p, /^Notifications/) },
	{ page: 'shell', state: 'chat', url: '/', steps: (p) => tap(p, 'Chat with Chief of Staff') },
	{ page: 'shell', state: 'more', url: '/', steps: async (p) => { const n = p.getByRole('navigation', { name: 'Main tabs' }); if (await n.isVisible()) await n.getByText('More', { exact: true }).click(); } },
	{ page: 'tasks' },
	{ page: 'tasks', state: 'board', mode: 'board' },
	{ page: 'tasks', state: 'ask-panel', mode: 'board', steps: (p) => tap(p, 'Choose') },
	{ page: 'tasks', state: 'search', mode: 'board', steps: (p) => p.getByRole('searchbox').or(p.getByPlaceholder('Find a task')).first().fill('sample') },
	{ page: 'tasks', state: 'personal', mode: 'board', steps: (p) => tap(p, 'Personal') },
	{ page: 'tasks', state: 'list', mode: 'board', url: '/?page=settings', steps: async (p) => { await tap(p, 'List'); await p.goto('/?page=tasks'); await expect(shell(p, 'tasks')).toBeVisible(); } },
	{ page: 'tasks', state: 'empty', mode: 'empty' },
	{ page: 'tasks', state: 'loading', mode: 'loading' },
	{ page: 'tasks', state: 'unavailable', mode: 'unavailable' },
	{ page: 'reminders' },
	{ page: 'reminders', state: 'detail', steps: (p) => tap(p, new RegExp('^' + reviewTitle)) },
	{ page: 'reminders', state: 'jobs', steps: (p) => tap(p, /Repeating jobs/) },
	{ page: 'reminders', state: 'calendar', steps: (p) => tap(p, /Calendar/) },
	{ page: 'reminders', state: 'personal', steps: (p) => tap(p, 'Personal') },
	{ page: 'reminders', state: 'empty', noReminders: true },
	{ page: 'reminders', state: 'unavailable', mode: 'empty' },
	{ page: 'reminders', state: 'loading', mode: 'loading' },
	{ page: 'scheduled' },
	{ page: 'agents' },
	{ page: 'agents', state: 'detail', steps: (p) => tap(p, 'Details for Chief of Staff') },
	{ page: 'agents', state: 'chat', steps: (p) => tap(p, 'Open chat with Chief of Staff') },
	{ page: 'agents', state: 'empty', mode: 'empty' },
	{ page: 'computers' },
	{ page: 'computers', state: 'detail', steps: (p) => tap(p, 'work-mac') },
	{ page: 'computers', state: 'empty', setup: (p) => p.route(/operation=computers$/, (r) => r.fulfill({ json: { ok: true, computers: [] } })) },
	{ page: 'computers', state: 'error', setup: (p) => p.route(/operation=computers$/, (r) => r.fulfill({ json: { ok: false, error: { code: 'COMPUTER_OFFLINE', message: 'Sample computer offline' } } })) },
	{ page: 'plans' },
	{ page: 'plans', state: 'detail', steps: (p) => tap(p, /Hub home redesign/) },
	{ page: 'plans', state: 'empty', mode: 'empty' },
	{ page: 'plans', state: 'loading', mode: 'loading' },
	{ page: 'plans', state: 'unavailable', mode: 'unavailable' },
	{ page: 'projects' },
	{ page: 'projects', state: 'harness', steps: harness },
	{ page: 'projects', state: 'components', steps: tab('Components') },
	{ page: 'projects', state: 'factories', steps: tab('Factories') },
	{ page: 'projects', state: 'overview', steps: tab('Overview') },
	{ page: 'projects', state: 'part', steps: part },
	{ page: 'projects', state: 'no-match', steps: (p) => p.getByLabel('Find a part').fill('zzzz') },
	{ page: 'platforms', url: '/?page=projects', steps: async (p) => { await tab('Platforms')(p); await expect(p.locator('[data-part="PlatformCard"]')).toHaveCount(6); } },
	{ page: 'platforms', state: 'ios', url: '/?page=projects', steps: async (p) => { await tab('Platforms')(p); await tap(p, '4 adapters on iOS'); } },
	{ page: 'app', url: '/?page=projects', steps: async (p) => { await harness(p); await p.locator('[data-action="open-app"]').click(); await expect(p.locator('[data-part="AppPage"]')).toBeVisible(); } },
	{ page: 'prototype', url: '/?page=projects', steps: async (p) => { await part(p); await tap(p, 'Open prototype'); await expect(p.getByRole('dialog', { name: 'Home', exact: true })).toBeVisible(); } },
	{ page: 'prototype', state: 'imported', url: '/', setup: async (p) => void (await importedProject(p, 'More space')), steps: async (p) => { await p.getByRole('navigation').getByRole('button', { name: /^Projects/ }).filter({ visible: true }).click(); await p.getByRole('group', { name: 'Choose a project' }).getByRole('button', { name: 'Élan' }).click(); await p.getByRole('region', { name: 'Élan · Initial plan' }).getByRole('button', { name: 'Prototype' }).click(); await p.getByRole('dialog', { name: 'Élan' }).getByRole('button', { name: /^Comments,/ }).click(); } },
	{ page: 'vault' },
	{ page: 'settings' },
	{ page: 'settings', state: 'light', steps: (p) => tap(p, 'Light') },
	{ page: 'settings', state: 'push', setup: async (p) => { await p.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' })); await p.route(/\/api\/push$|page=settings&operation=notifications$/, (r) => r.fulfill({ json: { available: true, publicKey, browsers: [], quiet: { enabled: true, start: '23:30', end: '07:15' } } })); } },
	{ page: 'quiethours', own: true, steps: (p) => jsonPage(p, 'quiethours', { push: { enabled: true, start: '23:30', end: '07:15' } }) },
	{ page: 'quiethours', state: 'schedule', own: true, steps: async (p) => { await jsonPage(p, 'quiethours', { push: { enabled: true, start: '23:30', end: '07:15' } }); await p.getByRole('switch', { name: 'Show schedule' }).click(); } },
	{ page: 'signin', own: true, steps: async (p) => { await hostedFixture(p, { signedIn: false }); await p.goto('/'); await expect(p.getByRole('button', { name: 'Sign in with Google' })).toBeVisible(); } },
	{ page: 'native', own: true, steps: async (p) => { await hostedFixture(p); await p.goto('/native/' + handoff); await expect(p.getByRole('textbox')).toBeVisible(); } },
	{ page: 'native', state: 'help', own: true, steps: async (p) => { await hostedFixture(p); await p.goto('/native/' + handoff); await p.getByText('What this allows', { exact: true }).click(); } },
	{ page: 'native', state: 'signed-out', own: true, steps: async (p) => { await hostedFixture(p, { signedIn: false }); await p.goto('/native/' + handoff); await expect(p.getByRole('button', { name: 'Sign in with Google' })).toBeVisible(); } },
	{ page: 'native', state: 'expired', own: true, steps: async (p) => { await hostedFixture(p, { native: { status: 'expired', resource: 'projects' } }); await p.goto('/native/' + handoff); await expect(p.getByText('This request has expired.')).toBeVisible(); } },
	{ page: 'about', own: true, steps: async (p) => { await hostedFixture(p); await p.goto('/about'); } }
];

async function prepare(p: Page, base: string, shot: Shot) {
	const { state, snapshot } = await fixture(p, base, shot.mode === 'board' ? 'default' : (shot.mode ?? 'default'));
	state.actor = ada;
	if (shot.mode === 'board') {
		await p.clock.setFixedTime(boardClock);
		const { plans, scheduled } = snapshot;
		Object.assign(snapshot, boardAnswer({ questions: 2, todoCount: 4 }), { plans, scheduled, reminders: [] });
	}
	if (shot.noReminders) snapshot.reminders = [];
	await projects(p);
	await shot.setup?.(p);
}

test.describe('Hub pictures', () => {
	test.use({ timezoneId: 'UTC', locale: 'en-US', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'allow' });
	for (const shot of shots)
		for (const [size, viewport] of Object.entries(sizes)) {
			const name = [shot.page, shot.state].filter(Boolean).join('-') + '-' + size;
			test(name, async ({ page, baseURL, browserErrors }) => {
				if (name.startsWith('plans-detail'))
					browserErrors.expectError({ type: 'console', message: 'Failed to load resource: the server responded with a status of 404 (Not Found)', source: new URL('/api/maps/plan-0', baseURL).href, reason: 'The mock plan has no Wayfinder map.' });
				test.setTimeout(60_000);
				page.setDefaultTimeout(10_000);
				await page.setViewportSize(viewport);
				await prepare(page, baseURL!, shot);
				if (!shot.own) {
					await page.goto(shot.url ?? '/?page=' + shot.page);
					await expect(page.locator('.hs-shell')).toBeVisible({ timeout: 30_000 });
					if (shot.mode !== 'loading') await page.waitForLoadState('networkidle');
				} else await chooseTheme(page, 'dark');
				await shot.steps?.(page);
				if (shot.mode !== 'loading') await page.waitForLoadState('networkidle');
				await page.mouse.move(0, 0);
				await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
				await page.waitForTimeout(400);
				const overlay = await page.locator('[role="dialog"]:visible, dialog[open]').count();
				if (!overlay) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
				const file = dir + '/' + name + '.png';
				const bytes = await page.screenshot({ path: file, fullPage: !overlay, animations: 'disabled', caret: 'hide' });
				writeFileSync(dir + '/.mock/' + name + '.json', JSON.stringify({ name, page: shot.page, state: shot.state ?? 'default', size, data: shot.mode ?? 'default', overlay: overlay > 0, sha256: createHash('sha256').update(bytes).digest('hex') }));
			});
		}
	test('every page in the registry and page-views.json has a picture', async () => {
		const { default: registry } = await import('../../../../designs/page-operations.json', { with: { type: 'json' } });
		const have = new Set(shots.map((s) => s.page));
		for (const id of [...Object.keys(registry.pages), ...Object.keys(definitions.pages)]) expect(have.has(id), id).toBe(true);
	});
});
