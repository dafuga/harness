import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	formatDeadControlIssues,
	verifyInteractiveControls
} from '../src/commands/development-tooling/factory-command/factoryRunUiControlCheck';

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
