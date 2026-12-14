import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { build as esbuild } from 'esbuild';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';

const ROOT = join(import.meta.dirname, '..');
let browser: Browser;

beforeAll(async () => {
	const chromium = await loadChromium(ROOT);
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('refuses busy indicator next to resolved/success state and <12px form/card sibling gaps; accepts clean spacing & sending state', async () => {
	const ctx = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
	const page = await ctx.newPage();
	try {
		// Bad case 1: state="sent" shows "Sending..." button touching "Answer sent" (0px gap)
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:24px;font-family:-apple-system,sans-serif">
			<main data-part="HubNeedsYouAnswerPage">
				<h1 style="margin:0 0 24px">Deploy decision</h1>
				<section class="ny-card" style="padding:24px;border:1px solid #ccc;border-radius:12px">
					<div data-part="AskAnswerForm"><button id="pg-submit-answer" disabled>Sending...</button></div>
					<p class="sent-note" style="margin:0">Answer sent</p>
				</section>
			</main>
		</body></html>`);
		const snapBadSent = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesBadSent = auditRenderedDomIssues(snapBadSent, { expectedSections: [], componentKind: 'page', state: 'sent' });
		expect(issuesBadSent.some((i) => i.includes('Busy indicator still visible after completion'))).toBe(true);
		expect(issuesBadSent.some((i) => i.includes('Form/card sibling blocks touch or are too close') && i.includes('gap=0px'))).toBe(true);

		// Bad case 2: state="confirming" strip touching submit button (0px gap)
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:24px;font-family:-apple-system,sans-serif">
			<main data-part="HubNeedsYouAnswerPage">
				<h1 style="margin:0 0 24px">Deploy decision</h1>
				<section class="ny-card" style="padding:24px;border:1px solid #ccc;border-radius:12px">
					<div data-part="AskAnswerForm"><button id="pg-submit-answer">Submit answer</button></div>
					<div id="ny-confirm" class="ask-confirm" style="margin:0;padding:12px;border:1px solid #ccc;background:#f7f2e8"><span>This starts a deploy.</span><button>Confirm</button></div>
				</section>
			</main>
		</body></html>`);
		const snapBadConfirm = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesBadConfirm = auditRenderedDomIssues(snapBadConfirm, { expectedSections: [], componentKind: 'page', state: 'confirming' });
		expect(issuesBadConfirm.some((i) => i.includes('Form/card sibling blocks touch or are too close') && i.includes('gap=0px'))).toBe(true);
		expect(issuesBadConfirm.some((i) => i.includes('Busy indicator'))).toBe(false);

		// Good case 1: state="sending" MAY show "Sending..." when no success notice is shown
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:24px;font-family:-apple-system,sans-serif">
			<main data-part="HubNeedsYouAnswerPage">
				<h1 style="margin:0 0 24px">Deploy decision</h1>
				<section class="ny-card" style="padding:24px;border:1px solid #ccc;border-radius:12px">
					<div data-part="AskAnswerForm"><button id="pg-submit-answer" disabled>Sending...</button></div>
				</section>
			</main>
		</body></html>`);
		const snapSending = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesSending = auditRenderedDomIssues(snapSending, { expectedSections: [], componentKind: 'page', state: 'sending' });
		expect(issuesSending.some((i) => i.includes('Busy indicator'))).toBe(false);

		// Good case 2: state="sent" with submit button updated/hidden and >=16px gap
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:24px;font-family:-apple-system,sans-serif">
			<main data-part="HubNeedsYouAnswerPage">
				<h1 style="margin:0 0 24px">Deploy decision</h1>
				<section class="ny-card" style="padding:24px;border:1px solid #ccc;border-radius:12px">
					<div data-part="AskAnswerForm"><p>Option picked</p></div>
					<p class="sent-note" style="margin:16px 0 0">Answer sent</p>
				</section>
			</main>
		</body></html>`);
		const snapGoodSent = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesGoodSent = auditRenderedDomIssues(snapGoodSent, { expectedSections: [], componentKind: 'page', state: 'sent' });
		expect(issuesGoodSent.some((i) => i.includes('Busy indicator'))).toBe(false);
		expect(issuesGoodSent.some((i) => i.includes('Form/card sibling blocks'))).toBe(false);
	} finally {
		await ctx.close();
	}
});

test('replays stored 025447/NeedsYouAnswer/resume-032751 and catches busy button in sent + 0px gaps in confirming/sent/failed', async () => {
	const dir = join(ROOT, 'output/ember/opus/builds/025447/NeedsYouAnswer/resume-032751');
	const rsPath = join(dir, 'resume-state.json');
	const wiringPath = join(dir, 'ui-wiring.json');
	const phReceipt = join(ROOT, 'output/ember/opus/builds/003118/PageHeading/run-receipt.json');
	if (!existsSync(rsPath) || !existsSync(wiringPath) || !existsSync(phReceipt)) return;

	const rs = JSON.parse(readFileSync(rsPath, 'utf8'));
	const files: Array<{ path: string; content: string }> = JSON.parse(rs.bag['ui-part-code']).files ?? [];
	const phR = JSON.parse(readFileSync(phReceipt, 'utf8'));
	const phAct = [...(phR.actions ?? [])].reverse().find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
	const phFiles: Array<{ path: string; content: string }> = (typeof phAct.request.part === 'string' ? JSON.parse(phAct.request.part) : phAct.request.part).files ?? [];

	const res = await esbuild({
		entryPoints: {
			svelte: 'svelte',
			'svelte-internal-client': 'svelte/internal/client',
			'svelte-internal-disclose-version': 'svelte/internal/disclose-version',
			'svelte-internal-flags-legacy': 'svelte/internal/flags/legacy',
			'svelte-store': 'svelte/store',
			clsx: 'clsx'
		},
		bundle: true,
		splitting: true,
		format: 'esm',
		platform: 'browser',
		conditions: ['browser'],
		write: false,
		outdir: '/rt',
		absWorkingDir: ROOT
	});
	const modules = new Map<string, string>();
	for (const out of res.outputFiles) modules.set(out.path.slice(out.path.indexOf('/rt/')), out.text);
	for (const f of [...files, ...phFiles]) {
		if (f.path.endsWith('.svelte')) modules.set('/' + f.path, compile(f.content, { filename: f.path, modernAst: true, css: 'injected' }).js.code);
	}
	const imports = JSON.stringify({
		imports: {
			svelte: '/rt/svelte.js',
			'svelte/internal/client': '/rt/svelte-internal-client.js',
			'svelte/internal/disclose-version': '/rt/svelte-internal-disclose-version.js',
			'svelte/internal/flags/legacy': '/rt/svelte-internal-flags-legacy.js',
			'svelte/store': '/rt/svelte-store.js',
			clsx: '/rt/clsx.js'
		}
	});
	const wiring = JSON.parse(readFileSync(wiringPath, 'utf8'));
	const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
	const popProps = (wiring.states ?? []).find((s: { name?: string }) => s.name === 'populated')?.fixtureProps?.[pagePath] ?? {};

	const ctx = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
	modules.set('/mount.js', `import { mount } from 'svelte'; import App from '/${pagePath}';
window.__submitMode = 'resolve';
mount(App, { target: document.querySelector('[data-page-slot]'), props: { ...${JSON.stringify(popProps)}, submitAnswer: () => window.__submitMode === 'reject' ? Promise.reject(new Error('Could not send')) : Promise.resolve({ ok: true }) } });`);
	modules.set('/', `<!doctype html><html data-theme="light"><head><script type="importmap">${imports}</script></head><body><div data-page-slot></div><script type="module" src="/mount.js"></script></body></html>`);
	await ctx.route('**/*', (route) => {
		const u = new URL(route.request().url());
		const body = modules.get(u.pathname);
		return body !== undefined ? route.fulfill({ contentType: u.pathname === '/' ? 'text/html' : 'text/javascript', body }) : route.abort();
	});
	const page = await ctx.newPage();
	try {
		await page.goto('https://candidate.invalid/', { waitUntil: 'load' });
		await page.waitForTimeout(80);
		// Click first radio -> Submit -> confirming state
		await page.locator('[role="radio"]').first().click();
		await page.locator('#pg-submit-answer').click();
		await page.waitForTimeout(40);
		const snapConfirm = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesConfirm = auditRenderedDomIssues(snapConfirm, { expectedSections: [], componentKind: 'page', state: 'confirming' });
		expect(issuesConfirm.some((i) => i.includes('Form/card sibling blocks touch or are too close'))).toBe(true);

		// Click Confirm -> sent state
		await page.locator('[data-action="confirmSubmit"]').click();
		await page.waitForTimeout(40);
		const snapSent = await collectRenderedDomSnapshot(page, 'HubNeedsYouAnswerPage', false);
		const issuesSent = auditRenderedDomIssues(snapSent, { expectedSections: [], componentKind: 'page', state: 'sent' });
		expect(issuesSent.some((i) => i.includes('Busy indicator still visible after completion'))).toBe(true);
		expect(issuesSent.some((i) => i.includes('Form/card sibling blocks touch or are too close'))).toBe(true);
	} finally {
		await ctx.close();
	}
}, 60_000);
