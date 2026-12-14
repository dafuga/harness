// Comprehensive v12.3 live-mode (real homeChatInput schema stub) + sample-honesty gate + 1440/768/390 live captures.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page, type Route } from '@playwright/test';
import { homeChatInput } from '../../reports/src/lib/projects-sessions/hub-home/homeChatInput';

const STUB_SESSION = { configured: true, signedIn: true, actor: { id: 'live-stub', name: 'Live Tester', email: 'live@example.com' } };
const NOW_MS = Date.UTC(2026, 11, 14, 8, 30, 0);
const VPS: ReadonlyArray<readonly [number, number]> = [[1440, 900], [768, 1024], [390, 844]];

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
	runs: [{ id: 'live-s1', title: 'Live scheduled check', source: 'tracker', dueState: 'past_due', dueAt: NOW_MS, updatedAt: NOW_MS }]
};

type ChatMode = 'queued-then-sent' | 'refused' | 'already-answered' | '500';
type StubMode = 'populated' | 'empty' | 'error' | 'slow' | 'unreadable';

async function shoot3(page: Page, dir: string | undefined, name: string) {
	if (!dir) return;
	mkdirSync(dir, { recursive: true });
	for (const [w, h] of VPS) {
		await page.setViewportSize({ width: w, height: h });
		await page.waitForTimeout(120);
		await page.screenshot({ path: join(dir, `${name}-${w}.png`), animations: 'disabled' });
	}
	await page.setViewportSize({ width: 1440, height: 900 });
}

function checkNoRawUnderscore(text: string, label: string, failures: string[]) {
	const m = /\b[a-z]+_[a-z]+\b/i.exec(text);
	if (m) failures.push(`${label}: raw underscore token visible "${m[0]}"`);
	if (/\b176\d{10}\b/.test(text)) failures.push(`${label}: raw epoch ms visible`);
}

async function installLiveStub(page: Page, mode: StubMode, chatMode: ChatMode, schemaErrors: string[], writes: string[]) {
	const pollCount = new Map<string, number>();
	await page.route('**/api/**', async (route: Route) => {
		const req = route.request();
		const url = new URL(req.url());
		const path = url.pathname;
		if (path === '/api/auth/status') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
		if (path === '/api/sync/hub-tables') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, syncedAt: NOW_MS }) });
		if (path === '/api/hub-home/chat' && req.method() === 'POST') {
			writes.push(`POST ${path}`);
			const body = JSON.parse(req.postData() || '{}');
			const parsed = homeChatInput.safeParse(body);
			if (!parsed.success) {
				schemaErrors.push(`Invalid POST /api/hub-home/chat: ${parsed.error.issues[0]?.message ?? 'schema error'}`);
				return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid-input' }) });
			}
			if (chatMode === '500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'server-error' }) });
			if (chatMode === 'already-answered') {
				return route.fulfill({ status: 200, headers: { 'X-Harness-Answer-Outcome': 'already-answered' }, contentType: 'application/json', body: JSON.stringify({ id: body.id, status: 'refused', reason: 'Already answered' }) });
			}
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
		if (mode === 'unreadable') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, asks: [], unreadable: 1 }) });
		}
		if (mode === 'empty') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tasks: [], asks: [], unreadable: 0, agents: [], plans: [], projects: [], liveReminders: [], runs: [] }) });
		}
		if (path === '/api/tasks') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tasks: LIVE_STUB_DATA.tasks }) });
		if (path.startsWith('/api/tasks/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIVE_STUB_DATA.taskDetail) });
		if (path === '/api/needs-you') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ asks: LIVE_STUB_DATA.asks, unreadable: 0 }) });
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
		const schemaErrors: string[] = [];
		const writes: string[] = [];

		await installLiveStub(page, 'populated', 'queued-then-sent', schemaErrors, writes);

		// Live Tasks, Home, NeedsYouList, Agents, Scheduled, TaskDetail
		for (const [route, picName, expectStr] of [
			['/preview/tasks', 'live-Tasks', 'Shows tasks in progress'],
			['/preview/home', 'live-Home', 'not connected yet'],
			['/preview/needs-you', 'live-NeedsYouList', 'Live deploy approval'],
			['/preview/agents', 'live-Agents', 'Direct agent chat is not connected in live mode yet'],
			['/preview/scheduled', 'live-Scheduled', 'Direct agent chat is not connected in live mode yet'],
			['/preview/tasks/live-t1', 'live-TaskDetail', 'Live in-progress task']
		] as const) {
			await page.goto(`${baseUrl}${route}?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(350);
			const txt = await page.locator('body').innerText();
			if (!txt.includes(expectStr)) failures.push(`Live ${route} missing "${expectStr}"`);
			if (route !== '/preview/home') checkNoRawUnderscore(txt, `Live ${route}`, failures);
			await shoot3(page, picturesDir, picName);
		}
		for (const r of ['/preview/settings', '/preview/vault']) {
			await page.goto(`${baseUrl}${r}?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(300);
			const pill = await page.locator('[data-sample-banner="true"]').innerText().catch(() => '');
			if (!pill.includes('not connected yet')) failures.push(`Live ${r} missing sample pill`);
		}

		// Live NeedsYouAnswer: missing itemId -> Question not found
		await page.goto(`${baseUrl}/preview/needs-you/missing-id?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		if (!(await page.locator('body').innerText()).includes('Question not found')) failures.push('Live NeedsYouAnswer missing itemId failed');

		// Live NeedsYouAnswer: before -> queued -> sent
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-before');
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(250);
		if (!(await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '')).includes('Queued')) failures.push('Live NeedsYouAnswer did not show Queued');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-queued');
		await page.waitForTimeout(3300);
		if (!(await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '')).includes('Sent')) failures.push('Live NeedsYouAnswer poll did not update to Sent');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-sent');

		// Live NeedsYouAnswer: refused & already-answered
		for (const [cm, pic] of [['refused', 'live-NeedsYouAnswer-refused'], ['already-answered', 'live-NeedsYouAnswer-already-answered']] as const) {
			await page.unroute('**/api/**');
			await installLiveStub(page, 'populated', cm, schemaErrors, writes);
			await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(300);
			await page.locator('[role="radio"]').first().click();
			await page.locator('button#pg-submit-answer').click();
			await page.waitForTimeout(250);
			if (!(await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '')).includes('Not delivered')) failures.push(`Live NeedsYouAnswer ${cm} missing Not delivered`);
			await shoot3(page, picturesDir, pic);
		}

		// Live unreadable > 0 on NeedsYouList and NeedsYouAnswer
		await page.unroute('**/api/**');
		await installLiveStub(page, 'unreadable', 'queued-then-sent', schemaErrors, writes);
		await page.goto(`${baseUrl}/preview/needs-you?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		const unList = await page.locator('body').innerText();
		if (!unList.includes('1 question cannot be shown here') || unList.includes('Nothing needs you')) failures.push('Live NeedsYouList unreadable > 0 failed');
		await shoot3(page, picturesDir, 'live-NeedsYouList-unreadable');
		await page.goto(`${baseUrl}/preview/needs-you/missing-id?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		if (!(await page.locator('body').innerText()).includes('This question cannot be shown here')) failures.push('Live NeedsYouAnswer unreadable > 0 failed');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-unreadable');

		// Live Chief of Staff chat: queued -> sent, and not delivered (refused)
		await page.unroute('**/api/**');
		await installLiveStub(page, 'populated', 'queued-then-sent', schemaErrors, writes);
		await page.goto(`${baseUrl}/preview/tasks?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('#chief-btn').click();
		await page.waitForTimeout(200);
		await page.locator('[data-part="ChiefOfStaffWidget"] textarea').fill('Live status check');
		await page.locator('[data-part="ChiefOfStaffWidget"] button:has-text("Send")').click();
		await page.waitForTimeout(250);
		await shoot3(page, picturesDir, 'live-ChiefChat-queued');
		await page.waitForTimeout(3300);
		await shoot3(page, picturesDir, 'live-ChiefChat-sent');
		await page.unroute('**/api/**');
		await installLiveStub(page, 'populated', 'refused', schemaErrors, writes);
		await page.locator('[data-part="ChiefOfStaffWidget"] textarea').fill('Will be refused');
		await page.locator('[data-part="ChiefOfStaffWidget"] button:has-text("Send")').click();
		await page.waitForTimeout(250);
		await shoot3(page, picturesDir, 'live-ChiefChat-not-delivered');

		// Empty / error / slow checks (0 writes, no sample bleed)
		for (const m of ['empty', 'error', 'slow'] as const) {
			const mWrites: string[] = [];
			await page.unroute('**/api/**');
			await installLiveStub(page, m, 'queued-then-sent', schemaErrors, mWrites);
			await page.goto(`${baseUrl}/preview/projects?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(m === 'slow' ? 850 : 300);
			if (mWrites.length > 0) failures.push(`Live [${m}] /preview/projects triggered write`);
			if ((await page.locator('body').innerText()).includes('Reports Portal')) failures.push(`Live [${m}] /preview/projects leaked sample`);
		}
		failures.push(...schemaErrors);

		// Sample honesty checks + picture of Agents "Open chat" visibly opening Chief drawer
		await page.unroute('**/api/**');
		const sampleWrites: string[] = [];
		await page.route('**/api/**', async (route: Route) => {
			const path = new URL(route.request().url()).pathname;
			if (path === '/api/auth/status') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
			if (!['GET', 'HEAD'].includes(route.request().method())) sampleWrites.push(`${route.request().method()} ${path}`);
			return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
		});
		await page.goto(`${baseUrl}/preview/needs-you/ask-1`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(200);
		const confirmBtn = page.locator('button[data-action="confirmSubmit"]');
		if ((await confirmBtn.count()) > 0 && (await confirmBtn.isVisible())) {
			await confirmBtn.click();
			await page.waitForTimeout(250);
		}
		const sampleAns = await page.locator('body').innerText();
		if (sampleAns.includes('Answer sent')) failures.push('Sample NeedsYouAnswer showed "Answer sent"');
		if (!sampleAns.includes('Sample mode: nothing was sent')) failures.push('Sample NeedsYouAnswer missing sample notice');

		await page.goto(`${baseUrl}/preview/agents`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('button:has-text("Open chat")').first().click();
		await page.waitForTimeout(250);
		if (!(await page.locator('[data-part="ChiefOfStaffWidget"]').isVisible().catch(() => false))) {
			failures.push('Sample Agents "Open chat" did not open Chief of Staff drawer');
		}
		if (picturesDir) {
			await page.screenshot({ path: join(picturesDir, 'sample-Agents-open-chat-1440.png'), animations: 'disabled' });
		}
		if (sampleWrites.length > 0) failures.push(`Sample honesty triggered writes: ${sampleWrites.join(', ')}`);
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
