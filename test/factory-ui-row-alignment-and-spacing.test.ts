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
			expect(goodIssues.filter((i) => /Vertical center misalignment|Uneven vertical spacing|Form\/card sibling blocks touch/i.test(i))).toEqual([]);

			// Reminders (resume-065839 repro): opaque white <div.reminder-row> with divider border-bottom at gap=0 inside section.ny-card
			await page.setContent(`
				<div data-part="HubRemindersPage" style="font-family:sans-serif;width:860px;background:#f5f2eb">
					<h1>Reminders</h1>
					<section class="ny-card" style="background:#fff;border:1px solid #ddd;border-radius:12px">
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px;background:#fff;border-bottom:1px solid #eee">
							<span>Call Sam Example</span><span>Dec 14</span>
						</div>
						<div class="reminder-row" style="display:flex;align-items:center;justify-content:space-between;padding:18px 20px;background:#fff">
							<span>Send invoice</span><span>Dec 15</span>
						</div>
					</section>
				</div>
			`);
			const remIssues = auditRenderedDomIssues(await collectRenderedDomSnapshot(page, 'HubRemindersPage', false), { expectedSections: [], componentKind: 'page' });
			expect(remIssues.filter((i) => /Form\/card sibling blocks touch|Uneven vertical spacing/i.test(i))).toEqual([]);

			// Settings: flush divided rows inside one card
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:860px;background:#f5f2eb">
					<h1>Settings</h1>
					<section class="card" style="background:#fff;border:1px solid #ddd;border-radius:12px">
						<div class="setting-row" style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;background:#fff;border-bottom:1px solid #eee">
							<span>Account</span><span>Sam Example</span>
						</div>
						<div class="setting-row" style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;background:#fff">
							<span>Theme</span><span>Light</span>
						</div>
					</section>
				</div>
			`);
			const setIssues = auditRenderedDomIssues(await collectRenderedDomSnapshot(page, 'HubSettingsPage', false), { expectedSections: [], componentKind: 'page' });
			expect(setIssues.filter((i) => /Form\/card sibling blocks touch|Uneven vertical spacing/i.test(i))).toEqual([]);

			// Vault & Scheduled: separate framed cards with >= 12px gap pass both checks
			await page.setContent(`
				<div data-part="HubVaultPage" style="font-family:sans-serif;width:860px;background:#f5f2eb">
					<h1>Vault requests</h1>
					<ul class="list" style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:16px">
						<li class="card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Approve deploy token</p></li>
						<li class="card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Approve billing secret</p></li>
					</ul>
				</div>
			`);
			const vaultIssues = auditRenderedDomIssues(await collectRenderedDomSnapshot(page, 'HubVaultPage', false), { expectedSections: [], componentKind: 'page' });
			expect(vaultIssues.filter((i) => /Form\/card sibling blocks touch|Uneven vertical spacing/i.test(i))).toEqual([]);

			await page.setContent(`
				<div data-part="HubScheduledPage" style="font-family:sans-serif;width:860px;background:#f5f2eb">
					<h1>Scheduled</h1>
					<div class="cards" style="display:flex;flex-direction:column;gap:14px">
						<article class="scheduled-card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Daily summary</p></article>
						<article class="scheduled-card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Nightly backup</p></article>
					</div>
				</div>
			`);
			const schedIssues = auditRenderedDomIssues(await collectRenderedDomSnapshot(page, 'HubScheduledPage', false), { expectedSections: [], componentKind: 'page' });
			expect(schedIssues.filter((i) => /Form\/card sibling blocks touch|Uneven vertical spacing/i.test(i))).toEqual([]);

			// Real fault: separate framed cards touching at gap=0 MUST still fail the 12px rule (and NOT uneven list-row spacing)
			await page.setContent(`
				<div data-part="HubScheduledPage" style="font-family:sans-serif;width:860px;background:#f5f2eb">
					<h1>Scheduled</h1>
					<div class="cards" style="display:flex;flex-direction:column;gap:0px">
						<article class="scheduled-card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Daily summary</p></article>
						<article class="scheduled-card" style="background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px"><p style="margin:0">Nightly backup</p></article>
					</div>
				</div>
			`);
			const touchIssues = auditRenderedDomIssues(await collectRenderedDomSnapshot(page, 'HubScheduledPage', false), { expectedSections: [], componentKind: 'page' });
			expect(touchIssues.some((i) => /Form\/card sibling blocks touch/i.test(i))).toBe(true);
			expect(touchIssues.some((i) => /Uneven vertical spacing/i.test(i))).toBe(false);
		} finally {
			await browser.close();
		}
	}, 20000);
});
