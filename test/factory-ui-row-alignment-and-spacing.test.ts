import { describe, expect, it } from 'vitest';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';

describe('eye checks: align-items:center row vertical alignment and uniform list-row spacing', () => {
	it('catches Reminders 065206 6px vertical center shift and 30px/18px uneven row spacing, and passes clean rows', async () => {
		const browser = await (await loadChromium(process.cwd())).launch({ chromiumSandbox: true });
		try {
			const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

			// Bad: Reminders 065206 desktop — margin-top:12px inside align-items:center row + row 2 with 30px top / 18px bottom
			await page.setContent(`
				<div data-part="HubRemindersPage" style="font-family:sans-serif;width:860px">
					<h1>Reminders</h1>
					<section class="card" style="border:1px solid #ddd;border-radius:12px">
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid #eee">
							<span class="title">Call Sam Example</span>
							<div class="meta" style="display:flex;align-items:center;gap:12px;margin-top:12px">
								<span>Dec 14, 2026, 9:00 AM</span><span>active</span>
							</div>
						</div>
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:30px 20px 18px">
							<span class="title">Send invoice to Alex Rivera</span>
							<div class="meta" style="display:flex;align-items:center;gap:12px">
								<span>Dec 15, 2026, 9:00 AM</span><span>upcoming</span>
							</div>
						</div>
					</section>
				</div>
			`);
			const badSnap = await collectRenderedDomSnapshot(page, 'HubRemindersPage', false);
			const badIssues = auditRenderedDomIssues(badSnap, { expectedSections: [], componentKind: 'page' });
			expect(badIssues.some((i) => /Vertical center misalignment in align-items:center row/i.test(i))).toBe(true);
			expect(badIssues.some((i) => /Uneven vertical spacing inside list row/i.test(i))).toBe(true);

			// Good: balanced align-items:center with margin:0 and equal 18px top/bottom padding
			await page.setContent(`
				<div data-part="HubRemindersPage" style="font-family:sans-serif;width:860px">
					<h1>Reminders</h1>
					<section class="card" style="border:1px solid #ddd;border-radius:12px">
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid #eee">
							<span class="title">Call Sam Example</span>
							<div class="meta" style="display:flex;align-items:center;gap:12px;margin:0">
								<span>Dec 14, 2026, 9:00 AM</span><span>active</span>
							</div>
						</div>
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px">
							<span class="title">Send invoice to Alex Rivera</span>
							<div class="meta" style="display:flex;align-items:center;gap:12px;margin:0">
								<span>Dec 15, 2026, 9:00 AM</span><span>upcoming</span>
							</div>
						</div>
					</section>
				</div>
			`);
			const goodSnap = await collectRenderedDomSnapshot(page, 'HubRemindersPage', false);
			const goodIssues = auditRenderedDomIssues(goodSnap, { expectedSections: [], componentKind: 'page' });
			expect(goodIssues.filter((i) => /Vertical center misalignment|Uneven vertical spacing/i.test(i))).toEqual([]);
		} finally {
			await browser.close();
		}
	}, 20000);
});
