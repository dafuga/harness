import { createHash } from 'node:crypto';
import { expect, type Page } from '../../../../test/support/browserTest';
import type { HostedState } from '../e2e/hosted-fixture';
import type { OwnerHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import {
	MORNING_ISO,
	MORNING_MS,
	PROTOTYPE_AGENTS,
	PROTOTYPE_ASKS,
	PROTOTYPE_REMINDERS,
	buildLiveOverview,
	prototypeQuota
} from './pageStateData';
import { applyProjectsFixture } from './projectPageState';

const PUSH_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/hub-unit-push';
const PUSH_KEY =
	'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
const PUSH_ID = createHash('sha256').update(PUSH_ENDPOINT).digest('hex');

function applySharedShell(state: HostedState, snapshot: OwnerHomeSnapshot) {
	state.actor = { ...state.actor, name: 'Daniel Fugere' };
	snapshot.vaultPending = 5;
	snapshot.providers.quota = prototypeQuota();
	snapshot.scheduled = [];
	snapshot.openAsks = PROTOTYPE_ASKS.map(([itemId, agentName, title, , hasOptions]) => ({
		itemId,
		agentId: agentName.toLowerCase(),
		agentName,
		title,
		question: title,
		since: MORNING_ISO,
		options: hasOptions
			? [
					{ label: 'Proceed', effect: 'Continues.', recommended: true as const },
					{ label: 'Hold', effect: 'Waits.' }
				]
			: []
	}));
	snapshot.reminders = PROTOTYPE_REMINDERS.map(([itemId, title, project, group, at, repeats]) => ({
		itemId,
		title,
		project,
		group,
		at,
		repeats,
		updatedAt: MORNING_ISO
	}));
	snapshot.agents = PROTOTYPE_AGENTS.map(([id, name, model, agentState, machine, task]) => ({
		id,
		name,
		state: agentState,
		sessions: agentState === 'working' ? 1 : 0,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId: agentState === 'offline' ? null : `task-${id}`,
		task,
		machine,
		model,
		since: MORNING_ISO,
		question: null,
		messages: []
	}));
	snapshot.liveOverview = buildLiveOverview();
}

async function applySettingsPush(page: Page, mode: string) {
	if (mode === 'empty') {
		await page.route('**/api/account/devices', (r) =>
			r.fulfill({ json: { currentDeviceId: null, devices: [] } })
		);
		await page.route(/\/api\/push(\/subscription)?$/, (r) =>
			r.fulfill({ json: { available: false } })
		);
		return;
	}
	if (mode !== 'default') return;
	await page.addInitScript(
		([endpoint]) => {
			Object.defineProperty(Notification, 'permission', {
				get: () => 'granted',
				configurable: true
			});
			const subscription = {
				endpoint,
				options: { applicationServerKey: null },
				toJSON: () => ({ endpoint, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }),
				unsubscribe: async () => true
			};
			const reg = {
				pushManager: {
					getSubscription: async () => subscription,
					subscribe: async () => subscription
				}
			};
			const sw = navigator.serviceWorker;
			if (sw) {
				Object.defineProperty(sw, 'getRegistration', {
					value: async () => reg,
					configurable: true
				});
				Object.defineProperty(sw, 'register', { value: async () => reg, configurable: true });
				Object.defineProperty(sw, 'ready', { get: () => Promise.resolve(reg), configurable: true });
			}
		},
		[PUSH_ENDPOINT]
	);
	await page.route(/\/api\/push(\/subscription)?$/, (route) =>
		route.fulfill({
			json: {
				available: true,
				publicKey: PUSH_KEY,
				quiet: { enabled: true, start: '22:00', end: '08:00' },
				browsers: [{ id: PUSH_ID, deliveredAt: null }]
			}
		})
	);
	await page.route('**/api/account/devices', (route) =>
		route.fulfill({
			json: {
				currentDeviceId: 'Main Mac',
				devices: ['Main Mac', 'iPhone', 'Second Mac', 'Chrome'].map((name) => ({
					id: name,
					name,
					lastSeenAt: MORNING_ISO
				}))
			}
		})
	);
}

export async function applyPageState(
	page: Page,
	state: HostedState,
	snapshot: OwnerHomeSnapshot,
	mode: string,
	route?: string
) {
	if (!route || !['home', 'projects', 'settings', 'signin'].includes(route)) return;
	await page.clock.setFixedTime(MORNING_MS);
	if (route === 'signin') {
		await page.route('**/api/auth/status', (r) =>
			r.fulfill({
				json: {
					actor: null,
					configured: true,
					clientId: 'fixture',
					devicePairing: { code: '482916' }
				}
			})
		);
		return;
	}
	applySharedShell(state, snapshot);
	if (route === 'home' && mode === 'empty') {
		snapshot.openAsks = [];
		snapshot.reminders = [];
		snapshot.liveOverview = {
			readAt: MORNING_ISO,
			projects: [],
			machines: [],
			hiddenRuns: 0,
			omittedRows: 0
		};
	}
	if (route === 'settings' && mode === 'empty') {
		snapshot.agents = [];
	}
	if (mode !== 'loading') {
		const controlled = PROTOTYPE_AGENTS.map(([id]) => id);
		await page.route('**/api/hub-home', (r) =>
			r.fulfill({
				json: {
					granted: true,
					actorId: state.actor.id,
					snapshot: mode === 'unavailable' ? null : snapshot,
					controlled,
					live: false,
					outgoingDrafts: false
				}
			})
		);
	}
	if (route === 'settings') await applySettingsPush(page, mode);
	if (route === 'projects') await applyProjectsFixture(page, snapshot, mode);
}

export async function waitPageState(page: Page, route: string, state: string): Promise<boolean> {
	if (route === 'signin') {
		await page.goto('/');
		await expect(page.locator('[data-part="SignInPage"]')).toBeVisible({ timeout: 15000 });
		await page.evaluate(async () => {
			await document.fonts.ready;
		});
		return true;
	}
	if (!['home', 'projects', 'settings'].includes(route) || state !== 'default') return false;
	await page.goto('/?page=' + route);
	await expect(page.locator('.hs-shell[data-page="' + route + '"]')).toBeVisible({
		timeout: 15000
	});
	if (route === 'home')
		await expect(page.locator('[data-part="HomePage"] [data-part="TaskCard"]')).toHaveCount(12);
	if (route === 'projects') {
		await expect(
			page.locator('[data-part="ProjectsPage"] [data-part="OpenBranches"]')
		).toBeVisible();
		await expect(
			page.locator('[data-part="ProjectsPage"] [data-part="PartCard"] img').first()
		).toBeVisible();
	}
	if (route === 'settings')
		await expect(page.locator('[data-part="SettingsPage"] [role="switch"]')).toHaveCount(4);
	await page.mouse.move(0, 0);
	await page.evaluate(async () => {
		await document.fonts.ready;
		window.scrollTo({ top: 0, behavior: 'instant' });
	});
	return true;
}
