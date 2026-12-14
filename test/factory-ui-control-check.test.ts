import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	formatDeadControlIssues,
	verifyInteractiveControls
} from '../src/commands/development-tooling/factory-command/factoryRunUiControlCheck';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { computeVisualFixtureSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

const ORIGIN = 'https://candidate.invalid';
let browser: Browser;

beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

async function runCheckOnHtml(part: string, html: string) {
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	let externalRequests = 0;
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== ORIGIN) {
			externalRequests += 1;
			return route.abort();
		}
		if (url.pathname === '/') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
		}
		return route.abort();
	});
	const page = await context.newPage();
	await page.setViewportSize({ width: 1440, height: 900 });
	try {
		const result = await verifyInteractiveControls(page, {
			part,
			reloadUrl: ORIGIN + '/'
		});
		return { result, externalRequests };
	} finally {
		await context.close();
	}
}

test('Agents 013210 bad case: flags dead enabled "Open chat" button whose onclick is a no-op', async () => {
	const html = `<!doctype html><html><body>
		<main data-part="HubAgentsPage">
			<header><h1>Agents</h1></header>
			<ul>
				<li>
					<article data-part="AgentCard">
						<h2>Review plan</h2>
						<button type="button" class="ny-review" data-action="openChat" aria-label="Open chat">Open chat</button>
					</article>
				</li>
			</ul>
		</main>
	</body></html>`;
	const { result, externalRequests } = await runCheckOnHtml('HubAgentsPage', html);
	expect(externalRequests).toBe(0);
	expect(result.checked).toBe(1);
	expect(result.deadControls.map((d) => d.label)).toEqual(['Open chat']);
	expect(formatDeadControlIssues(result)[0]).toContain('Dead control: enabled <button> "Open chat"');
	expect(result.durationMs).toBeLessThan(2000);
});

test('Vault 013211 bad case: flags dead "Review" and "History" buttons while passing valid Back to Home link', async () => {
	const html = `<!doctype html><html><body>
		<main data-part="HubVaultPage">
			<header>
				<h1>Vault</h1>
				<a id="pg-back-to-home" href="/home">Back to Home</a>
				<button id="pg-pending" type="button" aria-pressed="true" data-action="pending">Pending</button>
				<button id="pg-history" type="button" aria-pressed="false" data-action="history">History</button>
			</header>
			<ul>
				<li>
					<article data-part="VaultRequestCard">
						<h2>Approve release</h2>
						<button id="pg-review" type="button" data-action="review">Review</button>
					</article>
				</li>
			</ul>
		</main>
	</body></html>`;
	const { result, externalRequests } = await runCheckOnHtml('HubVaultPage', html);
	expect(externalRequests).toBe(0);
	expect(result.checked).toBe(4);
	const deadLabels = result.deadControls.map((d) => d.label);
	expect(deadLabels).toContain('Review');
	expect(deadLabels).toContain('History');
	expect(deadLabels).not.toContain('Back to Home');
	expect(result.durationMs).toBeLessThan(2000);
});

test('Reminders 013219 good case: passes cleanly with zero false alarms', async () => {
	const html = `<!doctype html><html><body>
		<main data-part="HubRemindersPage">
			<header><h1>Reminders</h1></header>
			<section class="card" data-field="liveReminders">
				<article data-part="ReminderCard">
					<h2>Check build status</h2>
					<p>Today 09:00</p>
				</article>
			</section>
		</main>
	</body></html>`;
	const { result, externalRequests } = await runCheckOnHtml('HubRemindersPage', html);
	expect(externalRequests).toBe(0);
	expect(result.checked).toBe(0);
	expect(result.deadControls).toEqual([]);
	expect(result.durationMs).toBeLessThan(2000);
});

test('accepts working links, ARIA/DOM toggles, bound action callbacks, and ignores disabled buttons', async () => {
	const html = `<!doctype html><html><body>
		<main data-part="HubGoodPage">
			<h1>Good</h1>
			<a href="/tasks/123">Open task</a>
			<button id="toggle-btn" type="button" aria-expanded="false">More</button>
			<button id="action-btn" type="button" data-action="openChat">Open chat</button>
			<button id="disabled-btn" type="button" disabled>Disabled</button>
			<div id="drawer" hidden>Drawer content</div>
		</main>
		<script>
			document.getElementById('toggle-btn').addEventListener('click', (e) => {
				const btn = e.currentTarget;
				const next = btn.getAttribute('aria-expanded') !== 'true';
				btn.setAttribute('aria-expanded', String(next));
				document.getElementById('drawer').hidden = !next;
			});
			document.getElementById('action-btn').addEventListener('click', () => {
				window.__harnessActionCalls = (window.__harnessActionCalls || 0) + 1;
			});
		</script>
	</body></html>`;
	const { result, externalRequests } = await runCheckOnHtml('HubGoodPage', html);
	expect(externalRequests).toBe(0);
	expect(result.checked).toBe(3);
	expect(result.deadControls).toEqual([]);
});

test('uiPartMount injects spies for forwarded child action props: (a) forwarded passes with 1 call+row, (b) unforwarded fails dead, (c) page-owned passes', async () => {
	const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
	const cardPath = 'packages/reports/src/built/components/ScheduledCard.svelte';
	const planSha256 = 'a'.repeat(64);
	const preparedTargets = [
		{
			part: 'ScheduledCard',
			target: cardPath,
			path: cardPath,
			planSha256,
			content: 'ScheduledCard\nrun -> ReadScheduled.read-scheduled\nopenChat -> OpenAgentChat.open-agent-chat\n'
		},
		{
			part: 'HubScheduledPage',
			target: pagePath,
			path: pagePath,
			planSha256,
			content: 'HubScheduledPage\nscheduled -> ReadScheduled.read-scheduled\nrefresh -> RefreshScheduled.refresh-scheduled\n'
		}
	];
	const cardSrc = `<script lang="ts">
		let { run, openChat = () => {} }: { run: { id: string; title: string }; openChat?: (r: unknown) => void } = $props();
	</script>
	<article data-part="ScheduledCard">
		<h2>{run.title}</h2>
		<button type="button" data-action="openChat" onclick={() => openChat(run)}>Open chat</button>
	</article>`;

	const forwardingPageSrc = `<script lang="ts">
		import ScheduledCard from '../components/ScheduledCard.svelte';
		let { scheduled = [], openChat = () => {}, refresh = () => {} }: { scheduled?: { id: string; title: string }[]; openChat?: (r: unknown) => void; refresh?: () => void } = $props();
	</script>
	<main data-part="HubScheduledPage">
		<h1>Scheduled</h1>
		<button type="button" data-action="refresh" onclick={() => refresh()}>Refresh</button>
		{#each scheduled as row (row.id)}
			<ScheduledCard run={row} openChat={openChat} />
		{/each}
	</main>`;

	const forgettingPageSrc = `<script lang="ts">
		import ScheduledCard from '../components/ScheduledCard.svelte';
		let { scheduled = [], openChat = () => {} }: { scheduled?: { id: string; title: string }[]; openChat?: (r: unknown) => void } = $props();
	</script>
	<main data-part="HubScheduledPage">
		<h1>Scheduled</h1>
		{#each scheduled as row (row.id)}
			<ScheduledCard run={row} />
		{/each}
	</main>`;

	const runtimeJson = execFileSync(
		'bun',
		[
			'-e',
			`import { uiRuntime } from './src/commands/development-tooling/factory-command/factoryRunUiRuntime.ts';
			const m = new Map();
			const imports = await uiRuntime('test-ctrl-forward', m);
			process.stdout.write(JSON.stringify({ imports, entries: [...m.entries()] }));`
		],
		{ cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
	);
	const runtimeBundle = JSON.parse(runtimeJson) as { imports: string; entries: Array<[string, string]> };

	const runCompiled = async (pageSrc: string) => {
		const bound = {
			part: 'HubScheduledPage',
			target: pagePath,
			state: 'populated',
			planSha256,
			props: { scheduled: [{ id: 'run-1', title: 'Morning digest' }] },
			designBindingSha256: 'b'.repeat(64)
		};
		const mounted = await uiPartMount(
			{
				part: 'HubScheduledPage',
				target: pagePath,
				planSha256,
				state: 'populated',
				'prepared-targets': preparedTargets,
				visualFixture: { ...bound, visualFixtureSha256: computeVisualFixtureSha256(bound) }
			},
			pagePath,
			pageSrc,
			false
		);
		const modules = new Map<string, string>(runtimeBundle.entries);
		modules.set('/' + pagePath, compile(pageSrc, { filename: pagePath, css: 'injected' }).js.code);
		modules.set('/' + cardPath, compile(cardSrc, { filename: cardPath, css: 'injected' }).js.code);
		modules.set(
			'/',
			`<!doctype html><html><head><script type="importmap">${runtimeBundle.imports}</script></head><body><script type="module" src="/mount.js"></script></body></html>`
		);
		modules.set('/mount.js', mounted.entry);
		const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
		await context.route('**/*', (route) => {
			const u = new URL(route.request().url());
			const body = modules.get(u.pathname);
			if (u.origin !== ORIGIN || !body) return route.abort();
			return route.fulfill({
				contentType: u.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript',
				body
			});
		});
		const page = await context.newPage();
		try {
			const result = await verifyInteractiveControls(page, {
				part: 'HubScheduledPage',
				reloadUrl: ORIGIN + '/'
			});
			const log = await page.evaluate(
				() => (window as unknown as { __harnessActionLog?: Array<{ prop: string; args: unknown[] }> }).__harnessActionLog ?? []
			);
			return { result, log };
		} finally {
			await context.close();
		}
	};

	// (a) & (c): Page forwards openChat to ScheduledCard AND owns refresh -> 0 dead controls, 1 call with row
	const forwarded = await runCompiled(forwardingPageSrc);
	expect(forwarded.result.deadControls).toEqual([]);
	const openChatCalls = forwarded.log.filter((e) => e.prop === 'openChat');
	expect(openChatCalls).toHaveLength(1);
	expect(openChatCalls[0].args[0]).toMatchObject({ id: 'run-1', title: 'Morning digest' });
	const refreshCalls = forwarded.log.filter((e) => e.prop === 'refresh');
	expect(refreshCalls).toHaveLength(1);

	// (b): Page forgets to forward openChat to ScheduledCard -> STILL reported dead!
	const forgotten = await runCompiled(forgettingPageSrc);
	expect(forgotten.result.deadControls.map((d) => d.label)).toEqual(['Open chat']);
});

test('selection group matrix (Pending/History, All/Tracker/Claude, Work/Personal): alive when unselected switches and returns; fails on 0 or >1 initial selections', async () => {
	const groupCases = [
		{ name: 'Pending/History', role: 'group', attr: 'aria-pressed', items: ['Pending', 'History'] },
		{ name: 'All/Tracker/Claude', role: 'tablist', attr: 'aria-selected', items: ['All', 'Tracker', 'Claude'] },
		{ name: 'Work/Personal', role: 'group', attr: 'aria-pressed', items: ['Work', 'Personal'] }
	];
	for (const g of groupCases) {
		const buttons = g.items
			.map((lbl, i) => `<button type="button" ${g.attr}="${i === 0 ? 'true' : 'false'}">${lbl}</button>`)
			.join('');
		const html = `<!doctype html><html><body>
			<main data-part="HubGroupPage">
				<h1>${g.name}</h1>
				<div role="${g.role}" aria-label="${g.name}">${buttons}</div>
			</main>
			<script>
				const btns = Array.from(document.querySelectorAll('[role="${g.role}"] button'));
				for (const btn of btns) {
					btn.addEventListener('click', () => {
						for (const b of btns) b.setAttribute('${g.attr}', b === btn ? 'true' : 'false');
					});
				}
			</script>
		</body></html>`;
		const { result } = await runCheckOnHtml('HubGroupPage', html);
		expect(result.deadControls).toEqual([]);
	}

	// Bad case: 0 initial selections -> "no initial selection"
	const noneSelectedHtml = `<!doctype html><html><body>
		<main data-part="HubGroupPage">
			<h1>Vault</h1>
			<div role="group" aria-label="Requests">
				<button type="button" aria-pressed="false">Pending</button>
				<button type="button" aria-pressed="false">History</button>
			</div>
		</main>
	</body></html>`;
	const noneRes = await runCheckOnHtml('HubGroupPage', noneSelectedHtml);
	expect(noneRes.result.deadControls.some((d) => d.reason.includes('no initial selection'))).toBe(true);

	// Bad case: 2 initial selections -> "multiple initial selections"
	const twoSelectedHtml = `<!doctype html><html><body>
		<main data-part="HubGroupPage">
			<h1>Vault</h1>
			<div role="group" aria-label="Requests">
				<button type="button" aria-pressed="true">Pending</button>
				<button type="button" aria-pressed="true">History</button>
			</div>
		</main>
	</body></html>`;
	const twoRes = await runCheckOnHtml('HubGroupPage', twoSelectedHtml);
	expect(twoRes.result.deadControls.some((d) => d.reason.includes('multiple initial selections'))).toBe(true);
});
