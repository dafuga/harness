import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	auditStressOverflowIssues,
	buildCardStressProps,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';

let browser: Browser;
beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('Agents 023422 phone: text Range overflowing card inner padding edge is caught, and stress props expand names/host/titles', async () => {
	const stressed = buildCardStressProps({
		agent: { name: 'Sam Example', host: 'Primary Mac', title: 'Short task' }
	}) as { agent: { name: string; host: string; title: string } };
	expect(stressed.agent.name.length).toBeGreaterThanOrEqual(25);
	expect(stressed.agent.host).toBe('Primary MacBook Pro');
	expect(stressed.agent.title.length).toBeGreaterThanOrEqual(85);

	const ctx = await browser.newContext({ offline: true, viewport: { width: 390, height: 844 } });
	const page = await ctx.newPage();
	try {
		// Bad case: AgentCard on 390px where .ny-kind ("Primary Mac") runs past the card's right padding edge
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:16px;font-family:-apple-system,sans-serif">
			<article data-part="AgentCard" style="box-sizing:border-box;width:168px;padding:16px;border:1px solid #cfd6e0;border-radius:14px;background:#fafcfe;color:#0d1a26">
				<div style="display:flex;gap:8px;align-items:center">
					<span style="width:28px;height:28px;flex:none">A</span>
					<div style="white-space:nowrap">
						<div style="font-size:13px;font-weight:600">Sam Example</div>
						<div class="ny-kind" style="font-size:12px">Primary MacBook Pro</div>
					</div>
				</div>
				<h2 style="font-size:15px">Review plan</h2>
			</article>
		</body></html>`);
		const snapBad = await collectRenderedDomSnapshot(page, 'AgentCard', false);
		const issuesBad = auditRenderedDomIssues(snapBad, { expectedSections: [], componentKind: 'card', state: 'populated' });
		expect(issuesBad.some((i) => i.includes('Content or controls overflow/clip outside card'))).toBe(true);
		const stressBad = auditStressOverflowIssues(snapBad);
		expect(stressBad.some((i) => i.includes('Stress sample overflow outside card inner edge'))).toBe(true);

		// Good case: wrapping / min-width:0 keeps text cleanly inside the card's inner padding edge
		await page.setContent(`<!doctype html><html><body style="margin:0;padding:16px;font-family:-apple-system,sans-serif">
			<article data-part="AgentCard" style="box-sizing:border-box;width:168px;padding:16px;border:1px solid #cfd6e0;border-radius:14px;background:#fafcfe;color:#0d1a26">
				<div style="display:flex;gap:8px;align-items:flex-start">
					<span style="width:28px;height:28px;flex:none">A</span>
					<div style="min-width:0;flex:1;overflow-wrap:anywhere">
						<div style="font-size:13px;font-weight:600">Sam Example</div>
						<div class="ny-kind" style="font-size:12px">Primary Mac</div>
					</div>
				</div>
				<h2 style="font-size:15px">Review plan</h2>
			</article>
		</body></html>`);
		const snapGood = await collectRenderedDomSnapshot(page, 'AgentCard', false);
		const issuesGood = auditRenderedDomIssues(snapGood, { expectedSections: [], componentKind: 'card', state: 'populated' });
		expect(issuesGood.some((i) => i.includes('overflow/clip outside card'))).toBe(false);
	} finally {
		await ctx.close();
	}
});

test('TaskDetail 023828 deterministic checks: (a) text overflowing 50%/999px circle/pill fails; (b) asymmetric page margins >4px at 390/768 fail', async () => {
	for (const width of [390, 768]) {
		const ctx = await browser.newContext({ offline: true, viewport: { width, height: 844 } });
		const page = await ctx.newPage();
		try {
			// Bad case: avatar text wider than 24px 50% circle + card left=24px, right=5px
			await page.setContent(`<!doctype html><html><body style="margin:0;padding:0;font-family:-apple-system,sans-serif;background:#f2efe3;color:#0d1a26">
				<main data-part="HubTaskDetailPage" style="margin:0;padding:0;width:100%">
					<h1 style="margin:0 0 20px 24px">Task detail</h1>
					<article style="box-sizing:border-box;margin-left:24px;margin-right:5px;width:${width - 29}px;padding:20px;background:#fafcfe;border:1px solid #cfd6e0;border-radius:14px">
						<h2>Verify release</h2>
						<span class="avatar" style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:#1b5a99;color:#fff;font-size:14px;white-space:nowrap">AGENTS</span>
					</article>
				</main>
			</body></html>`);
			const snapBad = await collectRenderedDomSnapshot(page, 'HubTaskDetailPage', false);
			const issuesBad = auditRenderedDomIssues(snapBad, { expectedSections: [], componentKind: 'page', state: 'populated' });
			expect(issuesBad.some((i) => i.includes('Text overflows rounded/circle box'))).toBe(true);
			expect(issuesBad.some((i) => i.includes('Asymmetric page margins'))).toBe(true);

			// Good case: single-letter avatar fits 28px circle + symmetric 24px left/right margins inside a 72px tablet sidebar gutter frame
			const gutter = width === 768 ? 72 : 0;
			const innerW = width - gutter;
			await page.setContent(`<!doctype html><html><body style="margin:0;padding:0;font-family:-apple-system,sans-serif;background:#f2efe3;color:#0d1a26">
				<div style="box-sizing:border-box;width:100%;padding-left:${gutter}px">
					<main data-part="HubTaskDetailPage" style="margin:0;padding:0;width:100%">
						<h1 style="margin:0 0 20px 24px">Task detail</h1>
						<section class="ny-card" style="box-sizing:border-box;margin:0 24px;width:${innerW - 48}px;padding:24px;background:#fafcfe;border:1px solid #cfd6e0;border-radius:14px">
							<h2>Verify release</h2>
							<ul style="margin:0;padding:0;list-style:none"><li>Option A</li></ul>
							<span class="avatar" style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#1b5a99;color:#fff;font-size:14px">A</span>
						</section>
					</main>
				</div>
			</body></html>`);
			const snapGood = await collectRenderedDomSnapshot(page, 'HubTaskDetailPage', false);
			const issuesGood = auditRenderedDomIssues(snapGood, { expectedSections: [], componentKind: 'page', state: 'populated' });
			expect(issuesGood.some((i) => i.includes('Text overflows rounded/circle box'))).toBe(false);
			expect(issuesGood.some((i) => i.includes('Asymmetric page margins'))).toBe(false);
			expect(issuesGood.some((i) => i.includes('Heading alignment mismatch'))).toBe(false);
		} finally {
			await ctx.close();
		}
	}
});
