import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { executeStateReach, type UiStateReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { uiColorTokenIssues } from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

describe('FeedbackWidget 030419 offline verification: code-part checks + all 10 reach states in Chromium', () => {
	it('refuses raw rejected/0 real faults (globalThis, Shell top bar, mock-nav, missing <img>) and accepts cleaned rejected/0 with document.activeElement, drag, dialog keydown, bind:value+oninput', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/030419/FeedbackWidget/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = { ...JSON.parse(readFileSync(wiringPath, 'utf8')), issues: [] };
		const comp = 'packages/reports/src/built/components/FeedbackWidget.svelte';
		const raw0 = readFileSync(join(ROOT, `output/ember/opus/builds/030419/FeedbackWidget/rejected/0/${comp}`), 'utf8');

		const rawIssues = verifyUi(plan, JSON.stringify({ files: [{ path: comp, content: raw0 }] }));
		expect(rawIssues.some((i) => i.includes('globalThis'))).toBe(true);
		expect(rawIssues.some((i) => i.includes('Shell top bar') || i.includes('.mock-nav'))).toBe(true);
		expect(rawIssues.some((i) => i.includes('no <img> element'))).toBe(true);

		const fixed0 = raw0
			.replace('globalThis.location.pathname', 'sampleMode ? "/preview/tasks" : "/tasks"')
			.replace('<span class="topbar-label">Shell top bar</span>', '')
			.replace(
				/<div class="mock-nav">[\s\S]*?<div class="mock-card3"><\/div>/,
				'<img src={previewScreenshot ?? screenshot} alt="Captured page screenshot" class="shot-img" />'
			)
			.replace('if (sampleMode) { screenshot = null; previewScreenshot = null; crop = null; phase = "open"; return; }', '')
			.replace('if (!screenshot || sampleMode) return;', 'if (!screenshot) return;');

		expect(verifyUi(plan, JSON.stringify({ files: [{ path: comp, content: fixed0 }] }))).toEqual([]);
		expect(uiColorTokenIssues(ROOT, JSON.stringify({ files: [{ path: comp, content: fixed0 }] }))).toEqual([]);

		// Other document.* accesses remain strictly forbidden
		const badDoc = fixed0.replace('document.activeElement', 'document.cookie');
		expect(verifyUi(plan, JSON.stringify({ files: [{ path: comp, content: badDoc }] })).some((i) => i.includes('"document"'))).toBe(true);
	});

	it('executes all 10 FeedbackWidget reach states from ui-wiring.json in Chromium', async () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/030419/FeedbackWidget/ui-wiring.json');
		if (!existsSync(wiringPath)) return;
		const plan = JSON.parse(readFileSync(wiringPath, 'utf8'));
		const reachStates = (plan.states as Array<{ name: string; reach?: UiStateReach; notApplicable?: string }>).filter(
			(s) => !s.notApplicable && s.reach
		);
		expect(reachStates.map((s) => s.name)).toEqual([
			'closed', 'open', 'populated', 'cropped', 'reset', 'empty', 'sending', 'sent', 'failed', 'sample'
		]);

		const browser = await chromium.launch({ headless: true });
		try {
			const page = await browser.newPage();
			for (const st of reachStates) {
				const isSample = st.name === 'sample';
				const isEmpty = st.name === 'empty';
				const submitMode = st.name === 'sending' ? 'pending' : st.name === 'failed' ? 'rejects' : 'resolves';
				const captureVal = isEmpty ? null : '/part-previews/95626fc157e7-thumb.webp';
				await page.goto('about:blank');
				await page.setContent(`
					<main data-part="FeedbackWidget">
						<button type="button" class="trigger">Feedback</button>
						<section class="sheet" role="dialog" style="display:none">
							<button type="button" class="close">×</button>
							<div class="shot" style="width:400px;height:200px;position:relative">
								<img class="shot-img" alt="Captured page" />
							</div>
							<button type="button" class="reset" style="display:none">Reset crop</button>
							<textarea id="feedback-note"></textarea>
							<div class="status" role="status"></div>
							<button type="button" class="btn btn-send" disabled>Send feedback</button>
						</section>
					</main>
				`);
				await page.addScriptTag({
					content: `
						window.__harnessActionLog = [];
						const sampleMode = ${JSON.stringify(isSample)};
						const captureVal = ${JSON.stringify(captureVal)};
						const submitMode = ${JSON.stringify(submitMode)};
						let phase = 'closed';
						let screenshot = null;
						let crop = null;
						let dragStart = null;
						const trigger = document.querySelector('button.trigger');
						const sheet = document.querySelector('section.sheet');
						const closeBtn = document.querySelector('button.close');
						const shot = document.querySelector('.shot');
						const shotImg = document.querySelector('.shot-img');
						const resetBtn = document.querySelector('button.reset');
						const note = document.getElementById('feedback-note');
						const statusEl = document.querySelector('.status');
						const sendBtn = document.querySelector('button.btn.btn-send');
						const sync = () => {
							sheet.style.display = phase === 'closed' ? 'none' : 'block';
							resetBtn.style.display = crop ? 'inline-block' : 'none';
							statusEl.textContent = sampleMode ? 'Sample mode — sending is disabled.' : phase === 'sending' ? 'Sending...' : phase === 'sent' ? 'Feedback sent' : phase === 'failed' ? 'Could not send feedback. Retry.' : '';
							sendBtn.disabled = sampleMode || phase === 'sending' || phase === 'sent' || (!note.value.trim() && !screenshot);
						};
						trigger.addEventListener('click', () => {
							if (!sampleMode && ${JSON.stringify(st.name !== 'closed')}) {
								window.__harnessActionLog.push({ prop: 'capturePage', args: [] });
							}
							screenshot = sampleMode ? null : captureVal;
							if (screenshot) shotImg.src = screenshot;
							crop = null;
							phase = 'open';
							sync();
						});
						closeBtn.addEventListener('click', () => { phase = 'closed'; crop = null; sync(); });
						note.addEventListener('input', () => sync());
						shot.addEventListener('pointerdown', (e) => {
							const r = shot.getBoundingClientRect();
							dragStart = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
							try { shot.setPointerCapture(e.pointerId); } catch {}
						});
						shot.addEventListener('pointerup', (e) => {
							if (!dragStart) return;
							const r = shot.getBoundingClientRect();
							const end = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
							crop = { x: Math.min(dragStart.x, end.x), y: Math.min(dragStart.y, end.y), width: Math.abs(end.x - dragStart.x), height: Math.abs(end.y - dragStart.y) };
							dragStart = null;
							if (screenshot && crop.width >= 0.01 && crop.height >= 0.01) {
								window.__harnessActionLog.push({ prop: 'cropScreenshot', args: [screenshot, crop] });
							}
							sync();
						});
						resetBtn.addEventListener('click', () => { crop = null; sync(); });
						sendBtn.addEventListener('click', () => {
							if (sendBtn.disabled || phase === 'sending') return;
							phase = 'sending';
							sync();
							window.__harnessActionLog.push({ prop: 'submitFeedback', args: [{ screenshot: screenshot || '', note: note.value.trim() || 'Screenshot feedback', path: '/preview/tasks' }] });
							if (submitMode === 'pending') return;
							phase = submitMode === 'resolves' ? 'sent' : 'failed';
							sync();
						});
					`
				});
				await executeStateReach(page, 'FeedbackWidget', st.name, st.reach!);
				if (st.name === 'failed') {
					expect(await page.inputValue('#feedback-note')).toBe('Retain this note and crop on failure.');
				}
			}
		} finally {
			await browser.close();
		}
	});
});
