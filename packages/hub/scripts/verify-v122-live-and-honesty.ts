// Comprehensive v12.3 live-mode (real homeChatInput schema stub) + sample-honesty gate + 1440/768/390 live captures.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page, type Route } from '@playwright/test';
import { homeChatInput } from '../../reports/src/lib/projects-sessions/hub-home/homeChatInput';

const STUB_SESSION = { configured: true, signedIn: true, actor: { id: 'live-stub', name: 'Live Tester', email: 'live@example.com' } };
const NOW_MS = Date.UTC(2026, 11, 14, 8, 30, 0);
const VPS: ReadonlyArray<readonly [number, number]> = [[1440, 900], [768, 1024], [390, 844]];

const UPCOMING_30 = Array.from({ length: 30 }, (_, i) => ({
	id: `live-s-${i + 1}`,
	title: `Upcoming check ${i + 1}`,
	source: i % 2 === 0 ? 'tracker' : 'claude',
	dueState: 'upcoming',
	dueAt: NOW_MS + (i + 1) * 3600_000,
	updatedAt: NOW_MS
}));

const LIVE_STUB_DATA = {
	tasks: [{ id: 'live-t1', title: 'Live in-progress task', status: 'in_progress', project: 'Live Project', assignedAgent: 'Agent Alpha', updatedAt: NOW_MS }],
	taskDetail: { task: { id: 'live-t1', title: 'Live in-progress task', status: 'in_progress', startedAt: NOW_MS, agent: 'Agent Alpha' }, latestNote: 'Live stub progress note' },
	asks: [{
		id: 'live-ask-1', itemId: 'live-ask-1', agentId: 'agent-alpha', title: 'Live deploy approval',
		question: 'Approve live stub deploy?',
		options: [{ label: 'Approve live', effect: 'Continues deploy', recommended: true }, { label: 'Hold', effect: 'Pauses deploy' }],
		confirm: null, createdAt: NOW_MS, updatedAt: NOW_MS, syncedAt: NOW_MS
	}],
	agents: [{ id: 'agent-alpha', name: 'Agent Alpha', state: 'Needs-You', machine: 'StudioMac-M3', task: 'Live in-progress task', updatedAt: NOW_MS }],
	plans: [{ id: 'live-p1', title: 'Live release plan', status: 'approved', updatedAt: NOW_MS, steps: [{ id: 's1', title: 'Verify' }] }],
	projects: [{ id: 'live-proj', name: 'Live Project', sourceRepository: 'org/live-proj', createdAt: NOW_MS, updatedAt: NOW_MS }],
	reminders: [{ id: 'live-r1', itemId: 'live-r1', title: 'Live reminder', dueAt: NOW_MS, updatedAt: NOW_MS, status: 'active' }]
};

type ChatMode = 'queued-then-sent' | 'queued-then-refused' | 'refused' | 'already-answered' | '500';
type StubMode = 'populated' | 'empty' | 'error' | 'slow' | 'unreadable' | 'partly-readable' | '401' | 'task-404' | 'no-table' | 'owner-403' | 'missing-cache' | 'collab-disabled';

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

function checkLiveTextHygiene(text: string, label: string, failures: string[]) {
	const m = /\b[a-z]+_[a-z]+\b/i.exec(text);
	if (m) failures.push(`${label}: raw underscore token visible "${m[0]}"`);
	if (/\b176\d{10}\b/.test(text)) failures.push(`${label}: raw epoch ms visible`);
	if (/\bHTTP\s+\d{3}\b/i.test(text)) failures.push(`${label}: raw HTTP status code visible`);
}

async function installLiveStub(
	page: Page,
	mode: StubMode,
	chatMode: ChatMode,
	schemaErrors: string[],
	writes: string[],
	postedChatIds: string[]
) {
	const pollCount = new Map<string, number>();
	await page.route('**/api/**', async (route: Route) => {
		const req = route.request();
		const url = new URL(req.url());
		const path = url.pathname;
		if (path === '/api/auth/status') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
		if (path === '/api/sync/hub-tables') {
			writes.push('SYNC');
			if (mode === 'no-table') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'D1_ERROR: no such table: hub_tasks' }) });
			if (mode === 'owner-403') return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'owner-only' }) });
			if (mode === 'missing-cache') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'CACHE binding missing' }) });
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, syncedAt: NOW_MS }) });
		}
		if (mode === '401') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'unauthorized' }) });
		if (mode === 'collab-disabled' && path.startsWith('/api/projects')) {
			return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'collaboration-disabled' }) });
		}
		if (path === '/api/hub-home/chat' && req.method() === 'POST') {
			writes.push(`POST ${path}`);
			const body = JSON.parse(req.postData() || '{}');
			const parsed = homeChatInput.safeParse(body);
			if (!parsed.success) {
				schemaErrors.push(`Invalid POST /api/hub-home/chat: ${parsed.error.issues[0]?.message ?? 'schema error'}`);
				return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid-input' }) });
			}
			postedChatIds.push(body.id);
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
			if (chatMode === 'queued-then-refused') {
				return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, status: 'refused', reason: 'Snapshot older than 90 s' }) });
			}
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, status: n >= 1 ? 'sent' : 'queued' }) });
		}
		if (!['GET', 'HEAD'].includes(req.method())) {
			writes.push(`${req.method()} ${path}`);
			return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'unexpected-write' }) });
		}
		if (mode === 'slow') await new Promise((r) => setTimeout(r, 600));
		if (mode === 'error') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'stub-500' }) });
		if (mode === 'task-404' && path.startsWith('/api/tasks/')) {
			return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not-found' }) });
		}
		if (mode === 'unreadable') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, asks: [], unreadable: 1 }) });
		if (mode === 'partly-readable') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, asks: LIVE_STUB_DATA.asks, unreadable: 1 }) });
		if (mode === 'empty') {
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tasks: [], asks: [], unreadable: 0, agents: [], plans: [], projects: [], liveReminders: [], runs: [] }) });
		}
		if (path === '/api/tasks') {
			writes.push('READ /api/tasks');
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tasks: LIVE_STUB_DATA.tasks }) });
		}
		if (path.startsWith('/api/tasks/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIVE_STUB_DATA.taskDetail) });
		if (path === '/api/needs-you') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ asks: LIVE_STUB_DATA.asks, unreadable: 0 }) });
		if (path === '/api/agents') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agents: LIVE_STUB_DATA.agents }) });
		if (path === '/api/plans') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ plans: LIVE_STUB_DATA.plans }) });
		if (path === '/api/projects') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: LIVE_STUB_DATA.projects }) });
		if (path === '/api/reminders') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ liveReminders: LIVE_STUB_DATA.reminders }) });
		if (path === '/api/scheduled') {
			if (url.searchParams.has('to')) {
				return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [{ id: 'old-1' }, { id: 'old-2' }] }) });
			}
			const cursor = url.searchParams.get('cursor');
			const slice = cursor === 'p2' ? UPCOMING_30.slice(25) : UPCOMING_30.slice(0, 25);
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: slice, nextCursor: cursor === 'p2' ? null : 'p2' }) });
		}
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
		const postedChatIds: string[] = [];

		await installLiveStub(page, 'populated', 'queued-then-sent', schemaErrors, writes, postedChatIds);

		// 1. Live Tasks, Home, NeedsYouList, Agents (Needs you + StudioMac-M3), Scheduled (>25 runs + 2 earlier), TaskDetail
		for (const [route, picName, expectStr] of [
			['/preview/tasks', 'live-Tasks', 'Shows tasks in progress'],
			['/preview/home', 'live-Home', 'not connected yet'],
			['/preview/needs-you', 'live-NeedsYouList', 'Live deploy approval'],
			['/preview/agents', 'live-Agents', 'StudioMac-M3'],
			['/preview/scheduled', 'live-Scheduled', '2 earlier runs without a result'],
			['/preview/tasks/live-t1', 'live-TaskDetail', 'Live in-progress task']
		] as const) {
			await page.goto(`${baseUrl}${route}?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(350);
			const txt = await page.locator('body').innerText();
			if (!txt.includes(expectStr)) failures.push(`Live ${route} missing "${expectStr}"`);
			if (route === '/preview/agents' && (!txt.includes('Needs you') || txt.includes('Needs-You'))) {
				failures.push('Live Agents did not format Needs-You -> Needs you');
			}
			if (route === '/preview/scheduled') {
				const count = await page.locator('[data-part="ScheduledCard"]').count();
				if (count !== 30) failures.push(`Live Scheduled pagination expected 30 upcoming runs, got ${count}`);
			}
			if (route !== '/preview/home') checkLiveTextHygiene(txt, `Live ${route}`, failures);
			await shoot3(page, picturesDir, picName);
		}

		// 2. Chief of Staff in live mode -> closed + "Chat is not connected yet." (no Example Mac)
		await page.goto(`${baseUrl}/preview/tasks?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('#chief-btn').click();
		await page.waitForTimeout(200);
		if (await page.locator('[data-part="ChiefOfStaffWidget"]').isVisible().catch(() => false)) {
			failures.push('Live Chief of Staff drawer opened with sample data instead of staying closed');
		}
		const liveChiefToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		if (!liveChiefToast.includes('Chat is not connected yet')) failures.push(`Live Chief click missing notice (got "${liveChiefToast}")`);

		// 3. NeedsYouAnswer: queued -> refused (NEVER shows "Answer sent" while queued or after refused; Try again reuses same id!)
		await page.unroute('**/api/**');
		postedChatIds.length = 0;
		await installLiveStub(page, 'populated', 'queued-then-refused', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-before');
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(300);
		const duringQueue = await page.locator('body').innerText();
		if (duringQueue.includes('Answer sent')) failures.push('Live NeedsYouAnswer showed "Answer sent" while queued');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-queued');
		await page.waitForTimeout(2400);
		const afterRefuse = await page.locator('body').innerText();
		if (afterRefuse.includes('Answer sent') || !afterRefuse.includes('Not delivered')) {
			failures.push('Live NeedsYouAnswer queued->refused failed (either showed Answer sent or missed Not delivered)');
		}
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-refused');
		// Click Try again and verify exact same UUID id is reused
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(300);
		if (postedChatIds.length < 2 || postedChatIds[0] !== postedChatIds[1]) {
			failures.push(`Live NeedsYouAnswer Try again did not reuse same id (${postedChatIds.join(' vs ')})`);
		}

		// 4. NeedsYouAnswer: queued -> sent (shows "Answer sent" ONLY after poll says sent)
		await page.unroute('**/api/**');
		await installLiveStub(page, 'populated', 'queued-then-sent', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(2500);
		if (!(await page.locator('body').innerText()).includes('Answer sent')) failures.push('Live NeedsYouAnswer queued->sent did not show Answer sent after poll');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-sent');

		// 5. NeedsYouAnswer: already-answered
		await page.unroute('**/api/**');
		await installLiveStub(page, 'populated', 'already-answered', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/needs-you/live-ask-1?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await page.locator('[role="radio"]').first().click();
		await page.locator('button#pg-submit-answer').click();
		await page.waitForTimeout(250);
		if (!(await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '')).includes('Not delivered')) failures.push('Live NeedsYouAnswer already-answered missing Not delivered');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-already-answered');

		// 6. Partly readable & all-unreadable NeedsYouList + unreadable/unknown NeedsYouAnswer
		await page.unroute('**/api/**');
		await installLiveStub(page, 'partly-readable', 'queued-then-sent', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/needs-you?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		const partTxt = await page.locator('body').innerText();
		if (!partTxt.includes('Live deploy approval') || !partTxt.includes('1 question cannot be shown here')) {
			failures.push('Live NeedsYouList partly-readable missed readable ask or unreadable hint');
		}
		await page.unroute('**/api/**');
		await installLiveStub(page, 'unreadable', 'queued-then-sent', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/needs-you?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		await shoot3(page, picturesDir, 'live-NeedsYouList-unreadable');
		await page.goto(`${baseUrl}/preview/needs-you/missing-id?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(300);
		if (!(await page.locator('body').innerText()).includes('This question cannot be shown here')) failures.push('Live NeedsYouAnswer unreadable > 0 failed');
		await shoot3(page, picturesDir, 'live-NeedsYouAnswer-unreadable');

		// 7. TaskDetail 404 -> "Task not found", NO Retry
		await page.unroute('**/api/**');
		await installLiveStub(page, 'task-404', 'queued-then-sent', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/tasks/missing-task?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		const td404 = await page.locator('body').innerText();
		if (!td404.includes('Task not found') || td404.includes('Retry')) failures.push('Live TaskDetail 404 did not show "Task not found" without Retry');

		// 8. 401 -> Sign-in view (NOT error + Retry)
		await page.unroute('**/api/**');
		await installLiveStub(page, '401', 'queued-then-sent', schemaErrors, writes, postedChatIds);
		await page.goto(`${baseUrl}/preview/tasks?data=live`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(350);
		const txt401 = await page.locator('body').innerText();
		if (!txt401.includes('Sign in to Harness') || txt401.includes('Retry')) failures.push('Live 401 did not switch to Sign-in view without Retry');

		// 9. Empty / error / slow checks (0 writes, no sample bleed, no HTTP codes) + sync-before-read order
		const syncIdx = writes.indexOf('SYNC');
		const readIdx = writes.indexOf('READ /api/tasks');
		if (syncIdx === -1 || readIdx === -1 || syncIdx > readIdx) {
			failures.push(`Live initial sync-before-read order failed (writes=${JSON.stringify(writes.slice(0, 6))})`);
		}
		// 9b. Missing live bindings (no such table / 403 owner-only / missing CACHE) & collaboration-disabled projects
		for (const [m, route, expectedMsg] of [
			['no-table', '/preview/tasks', 'Live data is not connected here yet'],
			['owner-403', '/preview/tasks', 'Live data is not connected here yet'],
			['missing-cache', '/preview/tasks', 'Live data is not connected here yet'],
			['collab-disabled', '/preview/projects', 'Projects are not connected here'],
			['collab-disabled', '/preview/projects/reports-portal', 'Projects are not connected here']
		] as const) {
			await page.unroute('**/api/**');
			await installLiveStub(page, m, 'queued-then-sent', schemaErrors, [], postedChatIds);
			await page.goto(`${baseUrl}${route}?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(350);
			const mTxt = await page.locator('body').innerText();
			if (!mTxt.includes(expectedMsg)) failures.push(`Live [${m}] ${route} missing "${expectedMsg}"`);
			if (mTxt.includes('There are no projects yet') || mTxt.includes('No tasks')) {
				failures.push(`Live [${m}] ${route} falsely showed empty list`);
			}
		}
		for (const m of ['empty', 'error', 'slow'] as const) {
			const mWrites: string[] = [];
			await page.unroute('**/api/**');
			await installLiveStub(page, m, 'queued-then-sent', schemaErrors, mWrites, postedChatIds);
			await page.goto(`${baseUrl}/preview/projects?data=live`, { waitUntil: 'domcontentloaded' });
			await page.waitForTimeout(m === 'slow' ? 850 : 300);
			const pTxt = await page.locator('body').innerText();
			if (mWrites.some((w) => w !== 'SYNC' && !w.startsWith('READ '))) failures.push(`Live [${m}] /preview/projects triggered write`);
			if (pTxt.includes('Reports Portal')) failures.push(`Live [${m}] /preview/projects leaked sample`);
			checkLiveTextHygiene(pTxt, `Live [${m}] /preview/projects`, failures);
		}
		failures.push(...schemaErrors);

		// 10. Sample honesty checks + picture of Agents "Open chat" visibly opening Chief drawer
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
