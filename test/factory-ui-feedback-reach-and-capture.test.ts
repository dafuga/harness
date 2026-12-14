import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import ts from 'typescript';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	executeStateReach,
	normalizeStateReach
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { feedbackWidgetStates } from '../src/commands/development-tooling/factory-command/uiWiringFeedbackStates';

const ORIGIN = 'https://candidate.invalid';
let browser: Browser;

beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('multi-action reach (actions[], expectDisabledAfter, drag, payload value equality, loud unstubbed action)', async () => {
	const states = feedbackWidgetStates();
	const sending = states.find((s) => s.name === 'sending') as { reach?: unknown } | undefined;
	const empty = states.find((s) => s.name === 'empty') as { reach?: unknown } | undefined;
	const cropped = states.find((s) => s.name === 'cropped') as { reach?: unknown } | undefined;
	expect(sending?.reach).toBeTruthy();
	expect(empty?.reach).toBeTruthy();
	expect(cropped?.reach).toBeTruthy();

	const normSending = normalizeStateReach(sending!.reach as never);
	expect(normSending.actions.map((a) => a.prop)).toEqual(['capturePage', 'submitFeedback']);
	expect(normSending.expectDisabledAfter).toEqual(['button.btn.btn-send']);

	const html = `<!doctype html><html><body style="margin:0;padding:16px">
		<div data-part="FeedbackWidget">
			<button class="trigger" type="button">Feedback</button>
			<div id="sheet" style="display:none">
				<div class="shot" style="width:200px;height:100px;background:#ddd;position:relative"></div>
				<div id="crop-box" style="display:none"></div>
				<textarea id="feedback-note"></textarea>
				<button class="btn btn-send" type="button">Send feedback</button>
				<button class="extra" type="button">Extra</button>
			</div>
		</div>
		<script>
			window.__harnessActionCalls = 0;
			window.__harnessActionLog = [];
			window.__harnessUnstubbedActionCalls = [];
			let captured = null;
			let sendingInFlight = false;
			const reachActions = window.__reachActions || [];
			const actionMap = Object.fromEntries(reachActions.map((a) => [a.prop, a]));
			function callAction(prop, ...args) {
				window.__harnessActionCalls += 1;
				window.__harnessActionLog.push({ prop, args, argTypes: args.map((a) => typeof a) });
				const spec = actionMap[prop];
				if (!spec) {
					window.__harnessUnstubbedActionCalls.push(prop);
					throw new Error('Unstubbed declared action called: ' + prop);
				}
				if (spec.outcome === 'pending') return new Promise(() => {});
				if (spec.outcome === 'rejects') return Promise.reject(new Error(spec.rejectMessage || 'Rejected'));
				return Promise.resolve(spec.resolveValue !== undefined ? spec.resolveValue : { ok: true });
			}
			const sheet = document.getElementById('sheet');
			const shot = document.querySelector('.shot');
			const cropBox = document.getElementById('crop-box');
			const note = document.getElementById('feedback-note');
			const sendBtn = document.querySelector('.btn-send');
			function syncSend() {
				sendBtn.disabled = sendingInFlight || (!captured && !note.value.trim());
			}
			document.querySelector('.trigger').addEventListener('click', async () => {
				captured = await callAction('capturePage');
				sheet.style.display = 'block';
				syncSend();
			});
			note.addEventListener('input', syncSend);
			let dragging = false;
			shot.addEventListener('mousedown', () => { dragging = true; });
			window.addEventListener('mouseup', async () => {
				if (!dragging) return;
				dragging = false;
				captured = await callAction('cropScreenshot', { x: 0.15, y: 0.2, width: 0.85, height: 0.5 });
				cropBox.style.display = 'block';
				cropBox.textContent = 'cropped';
			});
			sendBtn.addEventListener('click', () => {
				if (sendingInFlight) return;
				sendingInFlight = true;
				syncSend();
				void callAction('submitFeedback', { screenshot: captured, note: note.value, path: '/preview/tasks' });
			});
			document.querySelector('.extra').addEventListener('click', () => {
				callAction('undeclaredOp');
			});
		</script>
	</body></html>`;

	const runReach = async (stateName: string, reach: Record<string, unknown>) => {
		const ctx = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
		const page = await ctx.newPage();
		try {
			const norm = normalizeStateReach(reach as never);
			await page.setContent(
				`<script>window.__reachActions = ${JSON.stringify(norm.actions)};</script>` + html
			);
			await executeStateReach(page, 'FeedbackWidget', stateName, reach as never);
		} finally {
			await ctx.close();
		}
	};

	// 1. cropped: trigger -> capturePage resolves -> real mouse drag on .shot -> cropScreenshot resolves
	await runReach('cropped', cropped!.reach as Record<string, unknown>);

	// 2. empty: trigger -> capturePage resolves to null -> Send button disabled AFTER trigger click
	await runReach('empty', empty!.reach as Record<string, unknown>);

	// 3. sending: trigger -> capturePage resolves -> fill note -> double-click Send -> submitFeedback pending (1 call, exact screenshot) + disabled after
	await runReach('sending', sending!.reach as Record<string, unknown>);

	// 4. Bad case: sending with mismatched screenshot payload fails
	await expect(
		runReach('sending', {
			...(sending!.reach as Record<string, unknown>),
			actions: [
				{ prop: 'capturePage', outcome: 'resolves', resolveValue: '/part-previews/wrong.webp', expectedCalls: 1 },
				{
					prop: 'submitFeedback',
					outcome: 'pending',
					expectedCalls: 1,
					expectedPayloadKeys: ['screenshot', 'note', 'path'],
					expectedPayloadValues: { screenshot: '/part-previews/95626fc157e7-thumb.webp' }
				}
			]
		})
	).rejects.toThrow(/field "screenshot" expected/);

	// 5. Bad case: calling an unstubbed declared action fails loudly
	await expect(
		runReach('bad-unstubbed', {
			clicks: [{ selector: 'button.trigger' }, { selector: 'button.extra' }],
			actions: [{ prop: 'capturePage', outcome: 'resolves', resolveValue: null, expectedCalls: 1 }]
		})
	).rejects.toThrow(/unstubbed declared action\(s\) called: undeclaredOp/i);
});

test('feedbackCapturePage headless browser test: redacts password, hidden, [data-private], and api_token in PNG while keeping normal text visible and live DOM unchanged', async () => {
	const captureDir = join(process.cwd(), 'packages/hub/src/components/projects-sessions');
	const transpileFile = (name: string) =>
		ts.transpileModule(readFileSync(join(captureDir, name), 'utf8'), {
			compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext }
		}).outputText;
	const jsCode = transpileFile('feedbackCapturePage.ts');
	const redactCode = transpileFile('feedbackCaptureRedact.ts');

	const ctx = await browser.newContext({ offline: true, viewport: { width: 800, height: 600 } });
	await ctx.route('**/*', (route) => {
		const u = new URL(route.request().url());
		if (u.origin !== ORIGIN) return route.abort();
		if (u.pathname === '/capture.js') {
			return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: jsCode });
		}
		if (u.pathname === '/feedbackCaptureRedact' || u.pathname === '/feedbackCaptureRedact.js') {
			return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: redactCode });
		}
		if (u.pathname === '/') {
			return route.fulfill({
				contentType: 'text/html; charset=utf-8',
				body: `<!doctype html><html data-theme="light"><head><style>
					body { margin: 0; padding: 24px; background: #ffffff; color: #111111; font: 20px/1.4 sans-serif; }
					.row { margin: 16px 0; }
					input, .priv { display: block; width: 320px; height: 40px; padding: 6px 10px; font: 18px sans-serif; color: #111; background: #fff; border: 1px solid #999; }
				</style></head><body>
					<p id="norm" style="margin:0 0 16px;font-size:28px;font-weight:700;color:#000">Visible normal feedback text</p>
					<div class="row"><input type="password" id="pw" value="FakePass9988" /></div>
					<div class="row"><input type="hidden" id="hid" value="FakeHidden7766" /></div>
					<div class="row"><div data-private id="priv" class="priv">FakePrivate5544</div></div>
					<div class="row"><input type="text" name="api_token" id="tok" value="FakeToken3322" /></div>
					<script type="module">
						import * as mod from '/capture.js';
						window.__captureMod = mod;
					</script>
				</body></html>`
			});
		}
		return route.abort();
	});

	const page = await ctx.newPage();
	try {
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		await page.waitForFunction(() => Boolean((window as unknown as { __captureMod?: unknown }).__captureMod));
		const report = await page.evaluate(async () => {
			const mod = (window as unknown as {
				__captureMod: {
					createRedactedClone: (doc: Document) => HTMLElement | null;
					captureViewportPng: (doc: Document, win: Window) => Promise<{
						dataUrl: string;
						width: number;
						height: number;
						redactedCount: number;
					}>;
				};
			}).__captureMod;
			const clone = mod.createRedactedClone(document);
			const cloneHtml = clone ? clone.outerHTML : '';
			const captured = await mod.captureViewportPng(document, window);

			// Decode the produced PNG onto an offscreen canvas and inspect pixel regions
			const img = await new Promise<HTMLImageElement>((resolve, reject) => {
				const i = new Image();
				i.onload = () => resolve(i);
				i.onerror = () => reject(new Error('PNG decode failed'));
				i.src = captured.dataUrl;
			});
			const c = document.createElement('canvas');
			c.width = img.width;
			c.height = img.height;
			const cctx = c.getContext('2d')!;
			cctx.drawImage(img, 0, 0);

			const regionStats = (sel: string) => {
				const r = document.querySelector(sel)!.getBoundingClientRect();
				const x = Math.max(0, Math.floor(r.left) + 2);
				const y = Math.max(0, Math.floor(r.top) + 2);
				const w = Math.max(1, Math.floor(r.width) - 4);
				const h = Math.max(1, Math.floor(r.height) - 4);
				const d = cctx.getImageData(x, y, w, h).data;
				let darkPixels = 0;
				const distinct = new Set<string>();
				for (let i = 0; i < d.length; i += 4) {
					if (d[i] < 100 && d[i + 1] < 100 && d[i + 2] < 100) darkPixels += 1;
					if (distinct.size < 10) distinct.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
				}
				return { width: w, height: h, darkPixels, distinctColors: distinct.size };
			};

			return {
				prefixOk: captured.dataUrl.startsWith('data:image/png;base64,'),
				width: captured.width,
				height: captured.height,
				redactedCount: captured.redactedCount,
				cloneHtml,
				norm: regionStats('#norm'),
				pw: regionStats('#pw'),
				priv: regionStats('#priv'),
				tok: regionStats('#tok'),
				liveAfter: {
					pw: (document.getElementById('pw') as HTMLInputElement).value,
					hid: (document.getElementById('hid') as HTMLInputElement).value,
					priv: document.getElementById('priv')!.textContent,
					tok: (document.getElementById('tok') as HTMLInputElement).value
				}
			};
		});

		expect(report.prefixOk).toBe(true);
		expect(report.width).toBe(800);
		expect(report.height).toBe(600);
		expect(report.redactedCount).toBeGreaterThanOrEqual(3);

		// None of the 4 made-up secrets appear in the redacted clone
		for (const secret of ['FakePass9988', 'FakeHidden7766', 'FakePrivate5544', 'FakeToken3322']) {
			expect(report.cloneHtml).not.toContain(secret);
		}

		// Normal visible text has real painted ink pixels in the PNG
		expect(report.norm.darkPixels).toBeGreaterThan(50);
		expect(report.norm.distinctColors).toBeGreaterThan(1);

		// Password, [data-private], and api_token are solidly redacted (uniform single-color box, unreadable)
		expect(report.pw.distinctColors).toBe(1);
		expect(report.priv.distinctColors).toBe(1);
		expect(report.tok.distinctColors).toBe(1);

		// Live page field values are completely unchanged afterwards
		expect(report.liveAfter).toEqual({
			pw: 'FakePass9988',
			hid: 'FakeHidden7766',
			priv: 'FakePrivate5544',
			tok: 'FakeToken3322'
		});
	} finally {
		await ctx.close();
	}
});
