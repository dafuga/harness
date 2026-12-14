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
	await page.goto(`${baseUrl.replace(/\/+$/, '')}/preview/home`, { waitUntil: 'networkidle', timeout: 15_000 });

	const trigger = page.locator('button.trigger, button:has-text("Feedback")').first();
	if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
		await trigger.click();
		await page.waitForTimeout(250);
	}

	const note = page.locator('textarea#feedback-note, textarea').first();
	if ((await note.count()) > 0 && (await note.isVisible()) && (await note.isEnabled())) {
		await note.fill('Sample feedback note');
		await page.waitForTimeout(100);
	}

	const send = page.locator('button.btn-send, button:has-text("Send feedback")').first();
	if ((await send.count()) > 0 && (await send.isVisible()) && (await send.isEnabled())) {
		await send.click();
		await page.waitForTimeout(200);
	}

	const sampleNoticeFound = await hasSampleNotice(page);
	const ok = writes.length === 0 && sampleNoticeFound;
	return {
		flow: 'feedback',
		ok,
		writeRequests: writes,
		sampleNoticeFound,
		detail: ok
			? 'Opened Feedback in Sample mode with clear notice and 0 network writes'
			: writes.length > 0
				? `Unexpected network write(s): ${writes.join(', ')}`
				: 'Missing clear "Sample mode / nothing sent" notice in Feedback widget'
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
