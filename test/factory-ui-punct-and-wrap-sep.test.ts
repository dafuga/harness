import { describe, expect, it } from 'vitest';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';

describe('eye checks: space before punctuation and leading-separator wrapped lines', () => {
	it('catches literal and flex-gap spaces before punctuation, and wrapped lines starting with a separator', async () => {
		const browser = await (await loadChromium(process.cwd())).launch({ chromiumSandbox: true });
		try {
			const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

			// Bad 1: literal space before colon (Settings 061315 "Claude : 71% left") + percent
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:360px">
					<h1>Settings</h1>
					<p class="usage">Claude : 71% left</p>
				</div>
			`);
			const snapLit = await collectRenderedDomSnapshot(page, 'HubSettingsPage', false);
			const issuesLit = auditRenderedDomIssues(snapLit, { expectedSections: [], componentKind: 'page' });
			expect(issuesLit.some((i) => /Visible space before punctuation/i.test(i) && /Claude : 71%/.test(i))).toBe(true);

			// Bad 2: flex gap creating visible space before colon across sibling spans
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:360px">
					<h1>Settings</h1>
					<div class="usage-row" style="display:flex;gap:6px;align-items:baseline">
						<span>Claude</span><span>: 71% left</span>
					</div>
				</div>
			`);
			const snapFlex = await collectRenderedDomSnapshot(page, 'HubSettingsPage', false);
			const issuesFlex = auditRenderedDomIssues(snapFlex, { expectedSections: [], componentKind: 'page' });
			expect(issuesFlex.some((i) => /Visible space before punctuation/i.test(i))).toBe(true);

			// Bad 3: flex-wrap sibling starting wrapped line with "·" (Settings 061315 Account/Projects on phone)
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:220px">
					<h1>Settings</h1>
					<p class="meta" style="display:flex;flex-wrap:wrap;gap:4px">
						<span>Sam Example Long Name</span>
						<span>· sam@example.com</span>
					</p>
				</div>
			`);
			const snapWrapFlex = await collectRenderedDomSnapshot(page, 'HubSettingsPage', false);
			const issuesWrapFlex = auditRenderedDomIssues(snapWrapFlex, { expectedSections: [], componentKind: 'page' });
			expect(issuesWrapFlex.some((i) => /Wrapped line starts with a separator/i.test(i))).toBe(true);

			// Bad 4: single text node wrapping so line 2 starts with "·" or "|"
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:120px">
					<h1>Settings</h1>
					<p class="meta">Example Project · Dec 1, 2026</p>
				</div>
			`);
			const snapWrapText = await collectRenderedDomSnapshot(page, 'HubSettingsPage', false);
			const issuesWrapText = auditRenderedDomIssues(snapWrapText, { expectedSections: [], componentKind: 'page' });
			expect(issuesWrapText.some((i) => /Wrapped line starts with a separator/i.test(i))).toBe(true);

			// Good: clean punctuation, single-line separator, ellipsis, and code block exemption
			await page.setContent(`
				<div data-part="HubSettingsPage" style="font-family:sans-serif;width:360px">
					<h1>Settings</h1>
					<p class="usage">Claude: 71% left</p>
					<p class="meta">Sam Example · sam@example.com</p>
					<p class="note">Waiting ...</p>
					<code>foo : bar</code>
				</div>
			`);
			const snapGood = await collectRenderedDomSnapshot(page, 'HubSettingsPage', false);
			const issuesGood = auditRenderedDomIssues(snapGood, { expectedSections: [], componentKind: 'page' });
			expect(issuesGood.filter((i) => /Visible space before punctuation|Wrapped line starts with a separator/i.test(i))).toEqual([]);
		} finally {
			await browser.close();
		}
	}, 20000);
});
