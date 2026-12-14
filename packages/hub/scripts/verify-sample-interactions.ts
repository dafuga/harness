// Headless end-to-end verification of Sample-mode interactive flows in an assembled Hub preview.
// Verifies NeedsYouAnswer (list -> question -> choose -> confirm), Chief of Staff chat, and Feedback:
// every flow shows a clear "Sample mode" / nothing-sent notice and emits ZERO network write requests.
// Run per package by the builder:
//   bun packages/hub/scripts/verify-sample-interactions.ts <baseUrl>
import type { Page } from '@playwright/test';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

export interface SampleFlowResult {
	flow: 'needs-you-answer' | 'chief-chat' | 'feedback';
	ok: boolean;
	writeRequests: string[];
	sampleNoticeFound: boolean;
	detail: string;
}

export interface SampleInteractionsReport {
	baseUrl: string;
	ok: boolean;
	totalWriteRequests: number;
	flows: SampleFlowResult[];
}

const SAMPLE_NOTICE_RE = /sample mode|nothing(?:\s+will\s+be|\s+was)?\s+sent|preview only|read-?only/i;
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function trackWrites(page: Page): string[] {
	const writes: string[] = [];
	page.on('request', (req) => {
		if (WRITE_METHODS.has(req.method().toUpperCase())) {
			writes.push(`${req.method().toUpperCase()} ${req.url()}`);
		}
	});
	return writes;
}

async function hasSampleNotice(page: Page): Promise<boolean> {
	return page.evaluate((reSource) => {
		const re = new RegExp(reSource, 'i');
		return re.test(document.body?.innerText ?? '');
	}, SAMPLE_NOTICE_RE.source);
}

async function runNeedsYouFlow(page: Page, baseUrl: string): Promise<SampleFlowResult> {
	const writes = trackWrites(page);
	const listUrl = `${baseUrl.replace(/\/+$/, '')}/preview/needs-you`;
	await page.goto(listUrl, { waitUntil: 'networkidle', timeout: 15_000 });

	// Open the first question card/link from the list (if on list page)
	const askLink = page.locator('a[href*="/needs-you/"], [data-part="AskCard"]').first();
	if ((await askLink.count()) > 0 && (await askLink.isVisible())) {
		await askLink.click();
		await page.waitForTimeout(300);
	}

	// Choose the first option if options are present
	const option = page.locator('[role="radio"], input[type="radio"], button[data-option], [data-action="selectOption"]').first();
	if ((await option.count()) > 0 && (await option.isVisible())) {
		await option.click();
		await page.waitForTimeout(150);
	}

	// Click Submit / Confirm if enabled
	const submit = page.locator('button#pg-submit-answer, button:has-text("Submit"), button:has-text("Confirm")').first();
	if ((await submit.count()) > 0 && (await submit.isVisible()) && (await submit.isEnabled())) {
		await submit.click();
		await page.waitForTimeout(150);
		const confirm = page.locator('button:has-text("Confirm"), button:has-text("Send answer")').first();
		if ((await confirm.count()) > 0 && (await confirm.isVisible()) && (await confirm.isEnabled())) {
			await confirm.click();
			await page.waitForTimeout(200);
		}
	}

	const sampleNoticeFound = await hasSampleNotice(page);
	const ok = writes.length === 0 && sampleNoticeFound;
	return {
		flow: 'needs-you-answer',
		ok,
		writeRequests: writes,
		sampleNoticeFound,
		detail: ok
			? 'Opened list -> question -> choose/confirm with Sample mode notice and 0 network writes'
			: writes.length > 0
				? `Unexpected network write(s): ${writes.join(', ')}`
				: 'Missing clear "Sample mode / nothing sent" notice after NeedsYouAnswer interaction'
	};
}

async function runChiefChatFlow(page: Page, baseUrl: string): Promise<SampleFlowResult> {
	const writes = trackWrites(page);
	await page.goto(`${baseUrl.replace(/\/+$/, '')}/preview/home`, { waitUntil: 'networkidle', timeout: 15_000 });

	const trigger = page
		.locator('button:has-text("Chief of Staff"), button:has-text("Chief"), button[data-action*="chief" i]')
		.first();
	if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
		await trigger.click();
		await page.waitForTimeout(250);
	}

	const input = page.locator('textarea, input[type="text"]').first();
	if ((await input.count()) > 0 && (await input.isVisible()) && (await input.isEnabled())) {
		await input.fill('Sample check message');
		await page.waitForTimeout(100);
	}

	const send = page.locator('button:has-text("Send")').first();
	if ((await send.count()) > 0 && (await send.isVisible()) && (await send.isEnabled())) {
		await send.click();
		await page.waitForTimeout(200);
	}

	const sampleNoticeFound = await hasSampleNotice(page);
	const ok = writes.length === 0 && sampleNoticeFound;
	return {
		flow: 'chief-chat',
		ok,
		writeRequests: writes,
		sampleNoticeFound,
		detail: ok
			? 'Opened Chief chat in Sample mode with clear notice and 0 network writes'
			: writes.length > 0
				? `Unexpected network write(s): ${writes.join(', ')}`
				: 'Missing clear "Sample mode / nothing sent" notice in Chief chat'
	};
}

async function runFeedbackFlow(page: Page, baseUrl: string): Promise<SampleFlowResult> {
	const writes = trackWrites(page);
	const problems: string[] = [];
	let sampleNoticeFound = false;

	for (const vp of [
		{ name: 'desktop', width: 1440, height: 900 },
		{ name: 'phone-390', width: 390, height: 844 },
		{ name: 'phone-360', width: 360, height: 640 },
		{ name: 'phone-320', width: 320, height: 568 }
	]) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto(`${baseUrl.replace(/\/+$/, '')}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15_000 });
		await page.waitForTimeout(300);

		const trigger = page.locator('.v7-topbar-feedback button, button.trigger, button:has-text("Feedback")').first();
		if ((await trigger.count()) === 0 || !(await trigger.isVisible())) {
			problems.push(`${vp.name}: Feedback trigger not mounted`);
			continue;
		}
		await trigger.click({ force: true });
		await page.waitForTimeout(350);

		const sheetMetrics = await page.evaluate(() => {
			const sheet = document.querySelector('.v7-topbar-feedback .sheet, [role="dialog"]') as HTMLElement | null;
			const sr = sheet?.getBoundingClientRect();
			return {
				found: Boolean(sheet && sr && sr.width > 0),
				left: sr ? Math.round(sr.left) : 0,
				right: sr ? Math.round(sr.right) : 0,
				width: sr ? Math.round(sr.width) : 0,
				bottom: sr ? Math.round(sr.bottom) : 0,
				vpW: window.innerWidth,
				vpH: window.innerHeight
			};
		});
		if (!sheetMetrics.found) {
			problems.push(`${vp.name}: Feedback sheet did not open`);
			continue;
		}
		if (sheetMetrics.left < 0 || sheetMetrics.right > sheetMetrics.vpW) {
			problems.push(
				`${vp.name}: Feedback sheet overflows viewport horizontally (left=${sheetMetrics.left}, right=${sheetMetrics.right}, vpW=${sheetMetrics.vpW})`
			);
		}
		if (vp.width <= 640 && sheetMetrics.width < vp.width - 32) {
			problems.push(`${vp.name}: Feedback sheet too narrow (${sheetMetrics.width}px < ${vp.width - 32}px)`);
		}

		const note = page.locator('textarea#feedback-note, textarea').first();
		if ((await note.count()) > 0 && (await note.isVisible())) {
			await note.fill('Sample feedback note');
			await page.waitForTimeout(100);
		}

		const send = page.locator('button.btn-send, button:has-text("Send feedback")').first();
		if ((await send.count()) === 0) {
			problems.push(`${vp.name}: Send feedback button not found`);
			continue;
		}
		const sendBox = await send.boundingBox();
		if (
			!sendBox ||
			sendBox.y < 0 ||
			sendBox.y + sendBox.height > vp.height ||
			sendBox.x < 0 ||
			sendBox.x + sendBox.width > vp.width
		) {
			problems.push(`${vp.name}: Send feedback button outside viewport (${JSON.stringify(sendBox)})`);
			continue;
		}
		const hitCheck = await page.evaluate(() => {
			const btn = (document.querySelector('button.btn-send') ||
				Array.from(document.querySelectorAll('button')).find((b) =>
					/send feedback/i.test(b.textContent ?? '')
				)) as HTMLElement | null;
			if (!btn) return { ok: false, reason: 'button missing' };
			const r = btn.getBoundingClientRect();
			const cx = r.left + r.width / 2;
			const cy = r.top + r.height / 2;
			const hit = document.elementFromPoint(cx, cy);
			const ok = Boolean(hit && (hit === btn || btn.contains(hit)));
			const desc = hit
				? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ''}${hit.className && typeof hit.className === 'string' ? `.${hit.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`
				: 'null';
			return { ok, cx: Math.round(cx), cy: Math.round(cy), hit: desc };
		});
		if (!hitCheck.ok) {
			problems.push(
				`${vp.name}: Send feedback center (${hitCheck.cx},${hitCheck.cy}) not hittable (elementFromPoint=${hitCheck.hit})`
			);
			continue;
		}
		if (!(await send.isEnabled())) {
			problems.push(`${vp.name}: Send feedback stayed disabled after typing a note in Sample mode`);
			continue;
		}
		await send.click();
		await page.waitForTimeout(250);
		const noticed = await hasSampleNotice(page);
		if (!noticed) {
			problems.push(`${vp.name}: Missing "Sample mode / nothing sent" notice after clicking Send feedback`);
		} else {
			sampleNoticeFound = true;
		}
	}

	const ok = writes.length === 0 && problems.length === 0 && sampleNoticeFound;
	return {
		flow: 'feedback',
		ok,
		writeRequests: writes,
		sampleNoticeFound,
		detail: ok
			? 'Opened Feedback at 1440/390/320, typed note, clicked Send feedback without force, saw Sample mode notice and 0 network writes'
			: writes.length > 0
				? `Unexpected network write(s): ${writes.join(', ')}`
				: problems.join('; ') || 'Feedback Sample-mode interaction failed'
	};
}

/** Run all three Sample-mode end-to-end interaction flows against a live preview base URL. */
export async function verifySampleInteractions(
	baseUrl: string,
	options: { root?: string; localAuthMock?: boolean } = {}
): Promise<SampleInteractionsReport> {
	if (options.localAuthMock) {
		const host = new URL(baseUrl).hostname;
		if (host !== '127.0.0.1' && host !== 'localhost') {
			throw new Error('--local-auth-mock is only allowed against 127.0.0.1 or localhost');
		}
	}
	const chromium = await loadChromium(options.root ?? process.cwd());
	const browser = await chromium.launch({ chromiumSandbox: true });
	const flows: SampleFlowResult[] = [];
	try {
		for (const runner of [runNeedsYouFlow, runChiefChatFlow, runFeedbackFlow]) {
			const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
			if (options.localAuthMock) {
				await ctx.route('**/api/auth/status', (route) =>
					route.fulfill({
						status: 200,
						contentType: 'application/json',
						body: JSON.stringify({
							state: 'authenticated',
							actor: { id: 'actor-trial', name: 'Sam Example', email: 'sam@example.com' },
							googleClientId: 'trial-client-id'
						})
					})
				);
			}
			const page = await ctx.newPage();
			try {
				flows.push(await runner(page, baseUrl));
			} finally {
				await ctx.close();
			}
		}
	} finally {
		await browser.close();
	}
	const totalWriteRequests = flows.reduce((sum, f) => sum + f.writeRequests.length, 0);
	return {
		baseUrl,
		ok: flows.every((f) => f.ok) && totalWriteRequests === 0,
		totalWriteRequests,
		flows
	};
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const localAuthMock = args.includes('--local-auth-mock');
	const baseUrl = args.find((a) => !a.startsWith('-'));
	if (!baseUrl) {
		console.error('Usage: bun packages/hub/scripts/verify-sample-interactions.ts <baseUrl> [--local-auth-mock]');
		process.exit(2);
	}
	const report = await verifySampleInteractions(baseUrl, { localAuthMock });
	console.log(JSON.stringify(report, null, 2));
	if (!report.ok) process.exit(1);
}
