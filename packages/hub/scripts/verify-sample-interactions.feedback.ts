import type { Page } from '@playwright/test';
import type { SampleFlowResult } from './verify-sample-interactions.types';

const SAMPLE_NOTICE_RE = /sample mode|nothing(?:\s+will\s+be|\s+was)?\s+sent|preview only|read-?only/i;
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function trackWrites(page: Page): string[] {
	const writes: string[] = [];
	page.on('request', (req) => {
		if (WRITE_METHODS.has(req.method().toUpperCase())) {
			writes.push(`${req.method().toUpperCase()} ${req.url()}`);
		}
	});
	return writes;
}

export async function hasSampleNotice(page: Page): Promise<boolean> {
	return page.evaluate((reSource) => {
		const re = new RegExp(reSource, 'i');
		return re.test(document.body?.innerText ?? '');
	}, SAMPLE_NOTICE_RE.source);
}

async function checkFeedbackViewport(
	page: Page,
	baseUrl: string,
	vp: { name: string; width: number; height: number },
	problems: string[]
): Promise<boolean> {
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.goto(`${baseUrl.replace(/\/+$/, '')}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15_000 });
	await page.waitForTimeout(300);
	const trigger = page.locator('.v7-topbar-feedback button, button.trigger, button:has-text("Feedback")').first();
	if ((await trigger.count()) === 0 || !(await trigger.isVisible())) {
		problems.push(`${vp.name}: Feedback trigger not mounted`);
		return false;
	}
	await trigger.click({ force: true });
	await page.waitForTimeout(350);
	const m = await page.evaluate(() => {
		const sheet = document.querySelector('.v7-topbar-feedback .sheet, [role="dialog"]') as HTMLElement | null;
		const sr = sheet?.getBoundingClientRect();
		return {
			found: Boolean(sheet && sr && sr.width > 0),
			left: sr ? Math.round(sr.left) : 0,
			right: sr ? Math.round(sr.right) : 0,
			width: sr ? Math.round(sr.width) : 0,
			vpW: window.innerWidth
		};
	});
	if (!m.found) {
		problems.push(`${vp.name}: Feedback sheet did not open`);
		return false;
	}
	if (m.left < 0 || m.right > m.vpW) {
		problems.push(`${vp.name}: Feedback sheet overflows viewport horizontally (left=${m.left}, right=${m.right}, vpW=${m.vpW})`);
	}
	if (vp.width <= 640 && m.width < vp.width - 32) {
		problems.push(`${vp.name}: Feedback sheet too narrow (${m.width}px < ${vp.width - 32}px)`);
	}
	const note = page.locator('textarea#feedback-note, textarea').first();
	if ((await note.count()) > 0 && (await note.isVisible())) {
		await note.fill('Sample feedback note');
		await page.waitForTimeout(100);
	}
	const send = page.locator('button.btn-send, button:has-text("Send feedback")').first();
	if ((await send.count()) === 0) {
		problems.push(`${vp.name}: Send feedback button not found`);
		return false;
	}
	const sendBox = await send.boundingBox();
	if (!sendBox || sendBox.y < 0 || sendBox.y + sendBox.height > vp.height || sendBox.x < 0 || sendBox.x + sendBox.width > vp.width) {
		problems.push(`${vp.name}: Send feedback button outside viewport (${JSON.stringify(sendBox)})`);
		return false;
	}
	const hitCheck = await page.evaluate(() => {
		const btn = (document.querySelector('button.btn-send') ||
			Array.from(document.querySelectorAll('button')).find((b) => /send feedback/i.test(b.textContent ?? ''))) as HTMLElement | null;
		if (!btn) return { ok: false, cx: 0, cy: 0, hit: 'button missing' };
		const r = btn.getBoundingClientRect();
		const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
		const hit = document.elementFromPoint(cx, cy);
		const ok = Boolean(hit && (hit === btn || btn.contains(hit)));
		const desc = hit
			? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ''}${hit.className && typeof hit.className === 'string' ? `.${hit.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`
			: 'null';
		return { ok, cx: Math.round(cx), cy: Math.round(cy), hit: desc };
	});
	if (!hitCheck.ok) {
		problems.push(`${vp.name}: Send feedback center (${hitCheck.cx},${hitCheck.cy}) not hittable (elementFromPoint=${hitCheck.hit})`);
		return false;
	}
	if (!(await send.isEnabled())) {
		problems.push(`${vp.name}: Send feedback stayed disabled after typing a note in Sample mode`);
		return false;
	}
	await send.click();
	await page.waitForTimeout(250);
	if (!(await hasSampleNotice(page))) {
		problems.push(`${vp.name}: Missing "Sample mode / nothing sent" notice after clicking Send feedback`);
		return false;
	}
	return true;
}

export async function runFeedbackFlow(page: Page, baseUrl: string): Promise<SampleFlowResult> {
	const writes = trackWrites(page);
	const problems: string[] = [];
	let sampleNoticeFound = false;
	for (const vp of [
		{ name: 'desktop', width: 1440, height: 900 },
		{ name: 'phone-390', width: 390, height: 844 },
		{ name: 'phone-360', width: 360, height: 640 },
		{ name: 'phone-320', width: 320, height: 568 }
	]) {
		if (await checkFeedbackViewport(page, baseUrl, vp, problems)) sampleNoticeFound = true;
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
