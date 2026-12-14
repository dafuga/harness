import { describe, expect, it } from 'vitest';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot,
	judgeLayoutHints
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';

describe('eye checks: flex-column blank space (hard) and phone dialog offscreen input (hint)', () => {
	it('hard-fails flex-basis:220px blank void in column layout and emits judge hint for offscreen phone dialog required input', async () => {
		const browser = await (await loadChromium(process.cwd())).launch({ chromiumSandbox: true });
		try {
			const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

			// Bad case: FeedbackWidget 060811 phone layout (.hint flex: 1 0 220px in flex-direction: column pushes required textarea below visible dialog body)
			await page.setContent(`
				<div data-part="FeedbackWidget" style="font-family:sans-serif">
					<div role="dialog" style="display:flex;flex-direction:column;height:760px;overflow:hidden">
						<div class="sheet-body" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:16px">
							<h2>Send feedback</h2>
							<div style="height:360px;flex:0 0 auto;background:#eee">Preview</div>
							<div class="crop-bar" style="display:flex;flex-direction:column;gap:8px;flex:0 0 auto">
								<p class="hint" style="flex:1 0 220px;margin:0">Drag on the screenshot to crop an optional area.</p>
							</div>
							<label for="note" style="flex:0 0 auto">Note</label>
							<textarea id="note" required style="height:120px;flex:0 0 auto"></textarea>
						</div>
						<div class="footer" style="height:96px;flex:0 0 auto"><button>Send feedback</button></div>
					</div>
				</div>
			`);
			const badSnap = await collectRenderedDomSnapshot(page, 'FeedbackWidget', false);
			const badIssues = auditRenderedDomIssues(badSnap, { expectedSections: [], componentKind: 'card' });
			expect(badIssues.some((i) => /Unexplained blank space inside flex-column item/i.test(i) && /flex: 0 0 auto/.test(i))).toBe(true);
			// Phone dialog offscreen required input is a JUDGE HINT only, NOT a hard stop
			expect(badIssues.some((i) => /Phone dialog hint/i.test(i))).toBe(false);
			const hints = judgeLayoutHints(badSnap);
			expect(hints.some((h) => /Phone dialog hint/i.test(h) && /#note|textarea|note/i.test(h))).toBe(true);

			// Good case: flex: 0 0 auto at column breakpoint, required textarea fits visibly without scrolling
			await page.setContent(`
				<div data-part="FeedbackWidget" style="font-family:sans-serif">
					<div role="dialog" style="display:flex;flex-direction:column;height:760px;overflow:hidden">
						<div class="sheet-body" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:16px">
							<h2>Send feedback</h2>
							<div style="height:240px;background:#eee">Preview</div>
							<div class="crop-bar" style="display:flex;flex-direction:column;gap:8px">
								<p class="hint" style="flex:0 0 auto;margin:0">Drag on the screenshot to crop an optional area.</p>
							</div>
							<label for="note">Note</label>
							<textarea id="note" required style="height:96px"></textarea>
						</div>
						<div class="footer" style="height:96px;flex:0 0 auto"><button>Send feedback</button></div>
					</div>
				</div>
			`);
			const goodSnap = await collectRenderedDomSnapshot(page, 'FeedbackWidget', false);
			const goodIssues = auditRenderedDomIssues(goodSnap, { expectedSections: [], componentKind: 'card' });
			expect(goodIssues.filter((i) => /Unexplained blank space/i.test(i))).toEqual([]);
			expect(judgeLayoutHints(goodSnap)).toEqual([]);
		} finally {
			await browser.close();
		}
	}, 20000);
});
