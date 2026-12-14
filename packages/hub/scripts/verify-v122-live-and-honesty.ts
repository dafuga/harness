// Comprehensive v12.2 live-mode (real homeChatInput schema stub) + sample-honesty gate.
// Never sends any real POST to production; uses Playwright route interception against a local preview server.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page, type Route } from '@playwright/test';
import { homeChatInput } from '../../reports/src/lib/projects-sessions/hub-home/homeChatInput';

const STUB_SESSION = { configured: true, signedIn: true, actor: { id: 'live-stub', name: 'Live Tester', email: 'live@example.com' } };
const NOW_MS = Date.UTC(2026, 11, 14, 8, 30, 0);

const LIVE_STUB_DATA = {
	tasks: [{ id: 'live-t1', title: 'Live in-progress task', status: 'in_progress', project: 'Live Project', assignedAgent: 'Agent Alpha', updatedAt: NOW_MS }],
	taskDetail: { task: { id: 'live-t1', title: 'Live in-progress task', status: 'in_progress', startedAt: NOW_MS, agent: 'Agent Alpha' }, latestNote: 'Live stub progress note' },
	asks: [{
		id: 'live-ask-1', itemId: 'live-ask-1', agentId: 'agent-alpha', title: 'Live deploy approval',
		question: 'Approve live stub deploy?',
		options: [{ label: 'Approve live', effect: 'Continues deploy', recommended: true }, { label: 'Hold', effect: 'Pauses deploy' }],
		confirm: null, createdAt: NOW_MS, updatedAt: NOW_MS, syncedAt: NOW_MS
	}],
	agents: [{ id: 'agent-alpha', name: 'Agent Alpha', state: 'working', machine: 'Live Mac', task: 'Live in-progress task', updatedAt: NOW_MS }],
	plans: [{ id: 'live-p1', title: 'Live release plan', status: 'approved', updatedAt: NOW_MS, steps: [{ id: 's1', title: 'Verify' }] }],
	projects: [{ id: 'live-proj', name: 'Live Project', sourceRepository: 'org/live-proj', createdAt: NOW_MS, updatedAt: NOW_MS }],
	reminders: [{ id: 'live-r1', itemId: 'live-r1', title: 'Live reminder', dueAt: NOW_MS, updatedAt: NOW_MS, status: 'active' }],
	runs: [{ id: 'live-s1', title: 'Live scheduled check', source: 'tracker', dueState: 'upcoming', dueAt: NOW_MS, updatedAt: NOW_MS }]
};

async function installLiveStub(page: Page, mode: 'populated' | 'empty' | 'error' | 'slow', chatMode: 'queued-then-sent' | 'refused' | '500', schemaErrors: string[], writes: string[]) {
	const pollCount = new Map<string, number>();
	await page.route('**/api/**', async (route: Route) => {
		const req = route.request();
		const url = new URL(req.url());
		const path = url.pathname;
		if (path === '/api/auth/status') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
		}
		if (path === '/api/sync/hub-tables') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, syncedAt: NOW_MS }) });
		}
		if (path === '/api/hub-home/chat' && req.method() === 'POST') {
			writes.push(`POST ${path}`);
			const body = JSON.parse(req.postData() || '{}');
			const parsed = homeChatInput.safeParse(body);
			if (!parsed.success) {
				schemaErrors.push(`Invalid POST /api/hub-home/chat payload: ${parsed.error.issues[0]?.message ?? 'schema error'} (${JSON.stringify(body)})`);
				return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid-input' }) });
			}
			if (chatMode === '500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'server-error' }) });
			if (chatMode === 'refused') {
				return route.fulfill({ status: 200, headers: { 'X-Harness-Answer-Outcome': 'question-closed' }, contentType: 'application/json', body: JSON.stringify({ id: body.id, status: 'refused', reason: 'Snapshot older than 90 s' }) });
			}
			pollCount.set(body.id, 0);
			return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ id: body.id, status: 'queued' }) });
		}
		if (path === '/api/hub-home/chat' && req.method() === 'GET') {
			const id = url.searchParams.get('id') ?? '';
			const n = (pollCount.get(id) ?? 0) + 1;
			pollCount.set(id, n);
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, status: n >= 1 ? 'sent' : 'queued' }) });
		}
		if (!['GET', 'HEAD'].includes(req.method())) {
			writes.push(`${req.method()} ${path}`);
			return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'unexpected-write' }) });
		}
		if (mode === 'slow') await new Promise((r) => setTimeout(r, 600));
		if (mode === 'error') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'stub-500' }) });
		if (mode === 'empty') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tasks: [], asks: [], agents: [], plans: [], projects: [], liveReminders: [], runs: [] }) });
		}
		if (path === '/api/tasks') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tasks: LIVE_STUB_DATA.tasks }) });
		if (path.startsWith('/api/tasks/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIVE_STUB_DATA.taskDetail) });
		if (path === '/api/needs-you') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ asks: LIVE_STUB_DATA.asks }) });
		if (path === '/api/agents') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agents: LIVE_STUB_DATA.agents }) });
		if (path === '/api/plans') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ plans: LIVE_STUB_DATA.plans }) });
		if (path === '/api/projects') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: LIVE_STUB_DATA.projects }) });
		if (path === '/api/reminders') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ liveReminders: LIVE_STUB_DATA.reminders }) });
		if (path === '/api/scheduled') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: LIVE_STUB_DATA.runs }) });
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
	});
}

async function runGate(baseUrl: string, picturesDir?: string) {
	const failures: string[] = [];
	const browser = await chromium.launch({ headless: true });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await ctx.newPage();

		// 1. Live mode populated + real-schema chat + NeedsYouAnswer missing/queued->sent/refused/500 + Home/Settings/Vault sample pill
		const schemaErrors: string[] = [];
		const writes: string[] = [];
		await installLiveStub(page, 'populated', 'queued-then-sent', schemaErrors, writes);

		// NeedsYouAnswer missing itemId -> Question not found (never sample!)
		await page.goto(`${baseUrl}/preview/needs-you/missing-id?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(400);
		const missingText = await page.locator('body').innerText();
		if (!missingText.includes('Question not found') || missingText.includes('Approve the release plan')) {
			failures.push(`Live NeedsYouAnswer missing itemId leaked sample or lacked "Question not found"`);
		}

		// Live Tasks -> "Shows tasks in progress" + no raw epoch ms + capture 1440/768/390
		await page.goto(`${baseUrl}/preview/tasks?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(400);
		const tasksText = await page.locator('body').innerText();
		if (!tasksText.includes('Shows tasks in progress') || !tasksText.includes('Live in-progress task')) {
			failures.push('Live Tasks missing "Shows tasks in progress" or live task title');
		}
		if (/\b176\d{10}\b/.test(tasksText)) failures.push('Live Tasks rendered raw epoch ms');
		if (picturesDir) {
			mkdirSync(picturesDir, { recursive: true });
			for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]] as const) {
				await page.setViewportSize({ width: w, height: h });
				await page.waitForTimeout(150);
				await page.screenshot({ path: join(picturesDir, `live-Tasks-${w}.png`), animations: 'disabled' });
			}
			await page.setViewportSize({ width: 1440, height: 900 });
		}

		// Home/Settings/Vault in live mode -> Sample pill ("Sample data, not connected yet")
		for (const r of ['/preview/home', '/preview/settings', '/preview/vault']) {
			await page.goto(`${baseUrl}${r}?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(350);
			const pill = await page.locator('[data-sample-banner="true"]').innerText().catch(() => '');
			if (!pill.includes('not connected yet')) failures.push(`Live ${r} missing "Sample data, not connected yet" pill (got "${pill}")`);
		}
		if (picturesDir) {
			await page.goto(`${baseUrl}/preview/home?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(300);
			for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]] as const) {
				await page.setViewportSize({ width: w, height: h });
				await page.waitForTimeout(150);
				await page.screenshot({ path: join(picturesDir, `live-Home-${w}.png`), animations: 'disabled' });
			}
			await page.setViewportSize({ width: 1440, height: 900 });
		}

		// Agents in live mode -> Open chat disabled with reason
		await page.goto(`${baseUrl}/preview/agents?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		const openChatDis = await page.locator('button:has-text("Open chat")').first().isDisabled().catch(() => false);
		if (!openChatDis) failures.push('Live Agents "Open chat" button was not disabled');

		// NeedsYouAnswer live send: queued (202) -> polled sent (200)
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(250);
		const queuedToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		if (!queuedToast.includes('Queued')) failures.push(`Live NeedsYouAnswer queued did not show "Queued" (got "${queuedToast}")`);
		await page.waitForTimeout(3400);
		const sentToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		if (!sentToast.includes('Sent')) failures.push(`Live NeedsYouAnswer poll did not update to "Sent" (got "${sentToast}")`);

		// NeedsYouAnswer live refused (HTTP 200 status=refused) -> Not delivered
		await page.unroute('**/api/**');
		await installLiveStub(page, 'populated', 'refused', schemaErrors, writes);
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(300);
		const refusedToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		if (!refusedToast.includes('Not delivered')) failures.push(`Live NeedsYouAnswer refused(200) did not show "Not delivered" (got "${refusedToast}")`);

		// Empty / error / slow live checks (0 writes, no sample bleed)
		for (const m of ['empty', 'error', 'slow'] as const) {
			const mWrites: string[] = [];
			await page.unroute('**/api/**');
			await installLiveStub(page, m, 'queued-then-sent', schemaErrors, mWrites);
			await page.goto(`${baseUrl}/preview/projects?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(m === 'slow' ? 850 : 350);
			const txt = await page.locator('body').innerText();
			if (mWrites.length > 0) failures.push(`Live [${m}] /preview/projects triggered write without click`);
			if (txt.includes('Reports Portal')) failures.push(`Live [${m}] /preview/projects leaked sample "Reports Portal"`);
		}
		failures.push(...schemaErrors);

		// 2. Sample-mode honesty checks
		await page.unroute('**/api/**');
		const sampleWrites: string[] = [];
		await page.route('**/api/**', async (route: Route) => {
			const path = new URL(route.request().url()).pathname;
			if (path === '/api/auth/status') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
			if (!['GET', 'HEAD'].includes(route.request().method())) sampleWrites.push(`${route.request().method()} ${path}`);
			return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
		});
		// NeedsYouAnswer in sample mode: NO "Answer sent", shows "Sample mode: nothing was sent."
		await page.goto(`${baseUrl}/preview/needs-you/ask-1`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(250);
		const confirmBtn = page.locator('button[data-action="confirmSubmit"]');
		if ((await confirmBtn.count()) > 0 && (await confirmBtn.isVisible())) {
			await confirmBtn.click();
			await page.waitForTimeout(300);
		}
		const sampleAnsBody = await page.locator('body').innerText();
		if (sampleAnsBody.includes('Answer sent')) failures.push('Sample NeedsYouAnswer falsely showed "Answer sent"');
		if (!sampleAnsBody.includes('Sample mode: nothing was sent')) failures.push('Sample NeedsYouAnswer missing "Sample mode: nothing was sent"');

		// Agents in sample mode: "Open chat" opens Chief of Staff panel
		await page.goto(`${baseUrl}/preview/agents`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await page.locator('button:has-text("Open chat")').first().click();
		await page.waitForTimeout(250);
		if (!(await page.locator('[data-part="ChiefOfStaffWidget"]').isVisible().catch(() => false))) {
			failures.push('Sample Agents "Open chat" did not open Chief of Staff drawer');
		}

		// No "switched scope" or "Filter:" notices
		await page.goto(`${baseUrl}/preview/scheduled`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await page.locator('button#scope-personal').click().catch(() => {});
		await page.waitForTimeout(150);
		const schedBody = await page.locator('body').innerText();
		if (schedBody.includes('switched scope') || schedBody.includes('Filter:')) {
			failures.push('Sample Scheduled still showed forbidden "switched scope" or "Filter:" notice');
		}
		if (sampleWrites.length > 0) failures.push(`Sample honesty checks triggered writes: ${sampleWrites.join(', ')}`);
		await ctx.close();
	} finally {
		await browser.close();
	}
	return { ok: failures.length === 0, failures };
}

if (import.meta.main) {
	const baseUrl = process.argv[2];
	const picturesDir = process.argv[3];
	if (!baseUrl) { console.error('Usage: bun packages/hub/scripts/verify-v122-live-and-honesty.ts <baseUrl> [picturesDir]'); process.exit(2); }
	const res = await runGate(baseUrl, picturesDir);
	console.log(JSON.stringify(res, null, 2));
	if (!res.ok) process.exit(1);
}
