import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser } from '@playwright/test';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot,
	extractDesignSections
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';

let browser: Browser;

beforeAll(async () => {
	browser = await chromium.launch();
});

afterAll(async () => {
	await browser?.close();
});

const SANS_FONT_STYLE = '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}</style>';

async function auditHtml(
	html: string,
	part: string,
	options: {
		isShell?: boolean;
		designHtml?: string;
		omitted?: string[];
		viewport?: { width: number; height: number };
	} = {}
) {
	const page = await browser.newPage();
	try {
		await page.setViewportSize(options.viewport ?? { width: 1440, height: 900 });
		await page.setContent(SANS_FONT_STYLE + html, { waitUntil: 'load' });
		const snapshot = await collectRenderedDomSnapshot(page, part, options.isShell === true);
		const spec = options.designHtml
			? extractDesignSections(options.designHtml, options.omitted)
			: options.omitted?.length
				? { expectedSections: [], omitted: options.omitted }
				: undefined;
		return auditRenderedDomIssues(snapshot, spec);
	} finally {
		await page.close();
	}
}

test('output/show/225409 regression: all 7 broken built pages fail hard DOM eye checks', async () => {
	// 1. Agents (225409): completely blank content area
	const agentsIssues = await auditHtml(
		`<main data-part="HubAgentsPage" class="ny" style="min-height:400px"></main>`,
		'HubAgentsPage'
	);
	expect(agentsIssues.some((i) => /empty/i.test(i))).toBe(true);
	expect(agentsIssues.some((i) => /h1/i.test(i))).toBe(true);

	// 2. ProjectDetail (225409): no h1, says "3 apps" / "Apps 3" with 0 visible cards, unstyled "Apps3 apps"
	const projectDetailIssues = await auditHtml(
		`<style>.ny{padding:24px}.hx-pill{padding:2px 8px}</style>
		<main data-part="HubProjectDetailPage" class="ny">
			<a href="/projects">Projects</a>
			<div><span>PROJECT</span><h2>HarnessProject</h2><span class="hx-pill">3 apps</span></div>
			<div role="tablist"><button role="tab">Apps <span>3</span></button><button role="tab">Change history</button></div>
			<div><strong>Apps</strong><span>3 apps</span></div>
		</main>`,
		'HubProjectDetailPage'
	);
	expect(projectDetailIssues.some((i) => /h1/i.test(i))).toBe(true);
	expect(projectDetailIssues.some((i) => /count mismatch/i.test(i))).toBe(true);

	// 3. Projects (225409): no h1, cards without a title (icon + Open project button only)
	const projectsIssues = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc}</style>
		<main data-part="HubProjectsPage" class="ny">
			<h2>Projects</h2><p>Shared workspaces and recent activity.</p>
			<article class="ny-tile"><svg width="24" height="24"><rect width="24" height="24"/></svg><button>Open project</button></article>
			<article class="ny-tile"><svg width="24" height="24"><rect width="24" height="24"/></svg><button>Open project</button></article>
		</main>`,
		'HubProjectsPage'
	);
	expect(projectsIssues.some((i) => /h1/i.test(i))).toBe(true);
	expect(projectsIssues.some((i) => /card without a title/i.test(i))).toBe(true);

	// 4. Reminders (225409): no h1 with page title
	const remindersIssues = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc}</style>
		<main data-part="HubRemindersPage" class="ny">
			<p>Fri 11 Dec · Lisbon · Today</p>
			<article class="ny-tile"><h2>Review weekly notes</h2><button>Open</button></article>
		</main>`,
		'HubRemindersPage'
	);
	expect(remindersIssues.some((i) => /h1/i.test(i))).toBe(true);

	// 5. Scheduled (225409): no h1, raw ISO dates, and cut-off text
	const scheduledIssues = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:220px;padding:16px;border:1px solid #ccc}.meta{display:block;width:140px;overflow:hidden;white-space:nowrap}</style>
		<main data-part="HubScheduledPage" class="ny">
			<h2>Scheduled</h2><span class="hx-pill">1</span>
			<article class="ny-tile"><span class="meta">due · 2026-12-13T09:00:00Z</span><h3>Morning tracker digest</h3><button>Open chat</button></article>
		</main>`,
		'HubScheduledPage'
	);
	expect(scheduledIssues.some((i) => /h1/i.test(i))).toBe(true);
	expect(scheduledIssues.some((i) => /ISO date/i.test(i))).toBe(true);
	expect(scheduledIssues.some((i) => /cut-off/i.test(i))).toBe(true);

	// 6. TaskDetail (225409): missing design sections (Current work, Latest note, Open chat)
	const taskDetailDesign = `<main class="ny"><h1>Fix tracker sync</h1><section><h2>Current work</h2></section><section><h2>Latest note</h2></section><button>Open chat</button></main>`;
	const taskDetailIssues = await auditHtml(
		`<style>.ny{padding:24px}</style>
		<main data-part="HubTaskDetailPage" class="ny">
			<a href="/tasks">Tasks</a>
			<h1>Fix tracker sync</h1>
			<p>Task details</p>
		</main>`,
		'HubTaskDetailPage',
		{ designHtml: taskDetailDesign }
	);
	expect(taskDetailIssues.some((i) => /missing design section/i.test(i))).toBe(true);

	// 7. Vault (225409): title shown twice ("Vault" above "Vault") + loose icons floating outside cards
	const vaultIssues = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc;display:inline-block}</style>
		<main data-part="HubVaultPage" class="ny">
			<h2>Vault</h2><h1>Vault</h1>
			<div class="floating-icons"><svg width="16" height="16"><path d="M2 8l4 4 8-8"/></svg><svg width="16" height="16"><circle cx="8" cy="8" r="6"/></svg></div>
			<article class="ny-tile"><h3>Review vault request 101</h3><button>Review</button></article>
		</main>`,
		'HubVaultPage'
	);
	expect(vaultIssues.some((i) => /duplicate.*title|shown twice/i.test(i))).toBe(true);
	expect(vaultIssues.some((i) => /outside.*card/i.test(i))).toBe(true);
});

test('flags large empty top gap above content and allows elements omitted by plan', async () => {
	const gapIssues = await auditHtml(
		`<style>.ny{padding:24px}.spacer{height:300px}</style>
		<main data-part="HubProjectDetailPage" class="ny">
			<div class="spacer"></div>
			<h1>Harness</h1>
			<article class="ny-tile"><h2>Desktop</h2><button>Open</button></article>
		</main>`,
		'HubProjectDetailPage'
	);
	expect(gapIssues.some((i) => /empty gap|layout shift/i.test(i))).toBe(true);

	const designHtml = `<main><h1>Harness</h1><section><h2>Apps</h2></section><section><h2>Change history</h2></section></main>`;
	const omittedOk = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:240px;padding:16px;border:1px solid #ccc}</style>
		<main data-part="HubProjectDetailPage" class="ny">
			<h1>Harness</h1>
			<section><h2>Apps</h2><article class="ny-tile"><h3>Desktop</h3><button>Open</button></article></section>
		</main>`,
		'HubProjectDetailPage',
		{ designHtml, omitted: ['Change history'] }
	);
	expect(omittedOk).toEqual([]);
});

test('passes HubPagesShell and a clean built Agents page', async () => {
	const shellIssues = await auditHtml(
		`<style>.shell{min-height:100vh;display:flex;flex-direction:column}.topbar{height:60px;display:flex;align-items:center;justify-content:space-between}.topbar div,.topbar button{display:inline-flex;gap:8px}.body{display:flex;flex:1}.sidebar{width:210px}</style>
		<div class="shell" data-part="HubPagesShell">
			<header class="topbar"><div><button aria-pressed="true">Work</button> <button aria-pressed="false">Personal</button></div><button><span>D</span> <span>Account</span></button></header>
			<div class="body"><nav class="sidebar"><a href="/home" aria-current="page">Home</a><a href="/tasks">Tasks</a></nav><main class="content"></main></div>
		</div>`,
		'HubPagesShell',
		{ isShell: true }
	);
	expect(shellIssues).toEqual([]);

	const cleanAgents = await auditHtml(
		`<style>.ny{padding:24px}.ny-tile{width:260px;padding:16px;border:1px solid #ccc}</style>
		<main data-part="HubAgentsPage" class="ny">
			<h1>Agents</h1><span class="hx-pill">2</span>
			<p>Active coding agents</p>
			<article class="ny-tile"><h2>Builder</h2><p>Running build</p><button>Open chat</button></article>
			<article class="ny-tile"><h2>Planner</h2><p>Updating plans</p><button>Open chat</button></article>
		</main>`,
		'HubAgentsPage',
		{ designHtml: `<main><h1>Agents</h1><article><h2>Builder</h2><button>Open chat</button></article></main>` }
	);
	expect(cleanAgents).toEqual([]);
});

test('executeTestPartAndEyeReview forwards approved design sections, omitted elements, last accepted screenshot and DOM audit to judge', async () => {
	let capturedPrompt = '';
	let capturedFacts: Record<string, unknown> = {};
	const res = await executeTestPartAndEyeReview(
		{
			'module-test-result': { ok: true, passed: true },
			'ui-part-code': '{"files":[{"path":"packages/reports/src/built/pages/HubAgentsPage.svelte","content":"<main></main>"}]}',
			'judge-rows': [{ part: 'HubAgentsPage', target: 'packages/reports/src/built/pages/HubAgentsPage.svelte' }],
			approvedPlan: {
				uiWiring: {
					design: [{ viewport: 'desktop', html: '<main><h1>Agents</h1><section><h2>Active</h2></section></main>', css: '' }],
					omittedElements: ['Archived']
				}
			},
			'last-accepted-screenshot': 'output/accepted/Agents/desktop.png'
		},
		{
			'part-tester': async () => ({
				ok: true,
				passed: true,
				screenshots: [{ viewport: 'desktop', path: '1440.png' }],
				domAudit: { issues: [] }
			}),
			model: async (req) => {
				capturedPrompt = req.prompt;
				capturedFacts = req.facts;
				return {
					'part-review-result': {
						ok: true,
						passed: true,
						results: [
							{
								part: 'HubAgentsPage',
								target: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
								testerPassed: true,
								eyeReviewPassed: true
							}
						]
					}
				};
			}
		}
	);
	expect(res['part-review-result']).toBeDefined();
	expect(capturedPrompt).toContain('approved design');
	expect(capturedPrompt).toContain('last accepted');
	expect(capturedFacts['design-sections']).toBeDefined();
	expect(capturedFacts['omitted-elements']).toEqual(['Archived']);
	expect(capturedFacts['last-accepted-screenshot']).toBe('output/accepted/Agents/desktop.png');
});

test('PageHeading standalone component passes with populated title/countLabel at content height, fails if title missing or 900px tall', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		// Good: content-sized PageHeading with visible h1 title and countLabel="4"
		await page.setContent(
			SANS_FONT_STYLE +
				`<style>.ny-head{padding:16px 0;display:flex;align-items:flex-end;justify-content:space-between}.ny-title{margin:0;font-size:36px}</style>
			<header class="ny-head" data-part="PageHeading"><h1 class="ny-title">Scheduled</h1><span class="hx-pill">4</span><p>Upcoming runs</p></header>`,
			{ waitUntil: 'load' }
		);
		const goodSnap = await collectRenderedDomSnapshot(page, 'PageHeading', false);
		expect(
			auditRenderedDomIssues(goodSnap, { expectedSections: [], componentKind: 'heading', expectedTitle: 'Scheduled' })
		).toEqual([]);

		// Bad 1: missing visible title
		await page.setContent(
			`<style>.ny-head{padding:16px 0}</style>
			<header class="ny-head" data-part="PageHeading"><h1 class="ny-title"></h1><span class="hx-pill">4</span></header>`,
			{ waitUntil: 'load' }
		);
		const emptyTitleSnap = await collectRenderedDomSnapshot(page, 'PageHeading', false);
		expect(
			auditRenderedDomIssues(emptyTitleSnap, { expectedSections: [], componentKind: 'heading', expectedTitle: 'Scheduled' })
				.some((i) => /h1|title/i.test(i))
		).toBe(true);

		// Bad 2: stretched to 900px viewport height
		await page.setContent(
			`<style>.ny-head{min-height:100vh;height:100dvh}</style>
			<header class="ny-head" data-part="PageHeading"><h1>Scheduled</h1></header>`,
			{ waitUntil: 'load' }
		);
		const tallSnap = await collectRenderedDomSnapshot(page, 'PageHeading', false);
		expect(
			auditRenderedDomIssues(tallSnap, { expectedSections: [], componentKind: 'heading', expectedTitle: 'Scheduled' })
				.some((i) => /height|viewport/i.test(i))
		).toBe(true);
	} finally {
		await page.close();
	}
});

test('populatedPartFixture signs the populated state fixtureProps from approvedPlan for part-tester:run', async () => {
	const { populatedPartFixture } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunCallFactory'
	);
	const target = 'packages/reports/src/built/components/PageHeading.svelte';
	const sha = 'a'.repeat(64);
	const approvedPlan = {
		uiWiring: {
			states: [
				{
					name: 'populated',
					when: 'loaded',
					shows: 'heading',
					fixtureProps: { [target]: { title: 'Scheduled', countLabel: '4', subtitle: 'Upcoming' } }
				}
			]
		}
	};
	const res = populatedPartFixture(approvedPlan, 'PageHeading', target, sha);
	expect(res?.state).toBe('populated');
	expect(res?.visualFixture).toMatchObject({
		part: 'PageHeading',
		target,
		state: 'populated',
		planSha256: sha,
		props: { title: 'Scheduled', countLabel: '4', subtitle: 'Upcoming' }
	});
});

test('exempts exact 1px absolute sr-only screen-reader text while still failing genuinely cut-off labels', async () => {
	// Screen-reader-only 1px absolute clipped span passes
	const srOnlyOk = await auditHtml(
		`<style>.shell{min-height:100vh}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}</style>
		<div class="shell" data-part="HubPagesShell">
			<span class="sr-only">personal</span>
			<button>Work</button><button>Personal</button>
		</div>`,
		'HubPagesShell',
		{ isShell: true }
	);
	expect(srOnlyOk).toEqual([]);

	// Genuinely cut-off label (59px text inside a 40px box) MUST still fail
	const clippedFail = await auditHtml(
		`<style>.shell{min-height:100vh}.lbl{display:inline-block;width:40px;overflow:hidden;white-space:nowrap}</style>
		<div class="shell" data-part="HubPagesShell">
			<span class="lbl">personal</span>
		</div>`,
		'HubPagesShell',
		{ isShell: true }
	);
	expect(clippedFail.some((i) => /cut-off/i.test(i))).toBe(true);
});

test('captureUiPart and captureAndVerifyUiPlanStates collect all viewport and state failures together', async () => {
	const { captureUiPart } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPartCapture'
	);
	const { captureAndVerifyUiPlanStates } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiStateCapture'
	);
	const page = await browser.newPage();
	try {
		await page.route('**/*', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<div data-part="Other">Hi</div>' })
		);
		let errMsg = '';
		try {
			await captureUiPart(page, 'HubPagesShell', false, undefined, 'disabled');
		} catch (err) {
			errMsg = (err as Error).message;
		}
		expect(errMsg).toContain('1440x900');
		expect(errMsg).toContain('768x1024');
		expect(errMsg).toContain('390x844');
	} finally {
		await page.close();
	}

	let stateErr = '';
	try {
		await captureAndVerifyUiPlanStates(
			{
				root: process.cwd(),
				outDir: '/tmp/unused-state-capture',
				targets: [{ part: 'HubPagesShell', path: 'packages/reports/src/built/components/HubPagesShell.svelte' }],
				codeSha256: 'a'.repeat(64),
				planSha256: 'b'.repeat(64),
				planStates: ['disabled', 'empty']
			},
			{
				renderState: async (req) => {
					throw Object.assign(new Error(`boom-${req.state}`), { code: 'PART_REVIEW_FAILED' });
				}
			}
		);
	} catch (err) {
		stateErr = (err as Error).message;
	}
	expect(stateErr).toContain('boom-disabled');
	expect(stateErr).toContain('boom-empty');
});

test('fails when an optional pill/badge/field element is drawn visibly with empty text, passes when omitted', async () => {
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.setContent(
			`<style>.ny-head{padding:16px}.hx-pill{display:inline-flex;padding:4px 12px;border-radius:999px;background:#fff;border:1px solid #d5d0c0}</style>
			<header class="ny-head" data-part="PageHeading"><h1>Scheduled</h1><span class="hx-pill" data-field="countLabel"></span></header>`,
			{ waitUntil: 'load' }
		);
		const emptyPillSnap = await collectRenderedDomSnapshot(page, 'PageHeading', false);
		expect(
			auditRenderedDomIssues(emptyPillSnap, { expectedSections: [], componentKind: 'heading', expectedTitle: 'Scheduled' })
				.some((i) => /empty optional element|empty.*pill/i.test(i))
		).toBe(true);

		// When omitted via {#if countLabel}, no empty pill is drawn -> passes
		await page.setContent(
			`${SANS_FONT_STYLE}<style>.ny-head{padding:16px}.hx-pill{display:inline-flex;padding:4px 12px;border-radius:999px;background:#fff;border:1px solid #d5d0c0}</style>
			<header class="ny-head" data-part="PageHeading"><h1>Scheduled</h1></header>`,
			{ waitUntil: 'load' }
		);
		const cleanSnap = await collectRenderedDomSnapshot(page, 'PageHeading', false);
		expect(
			auditRenderedDomIssues(cleanSnap, { expectedSections: [], componentKind: 'heading', expectedTitle: 'Scheduled' })
		).toEqual([]);
	} finally {
		await page.close();
	}
});

test('plan-driven verifyPageContent replaces old per-page hardcodes, names missing row text, allows omitted apps on ProjectDetail, and accepts PlanCard .ny-q title', async () => {
	const { verifyPageContent } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPageProof'
	);
	const page = await browser.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });

		// 1. Reminders with flat reminders[] (no old work/personal groups) PASSES
		await page.setContent(
			`<style>.ny{padding:16px}.ny-tile{padding:12px}</style>
			<main data-page-slot><section class="ny" data-part="HubRemindersPage"><h1>Reminders</h1><article class="ny-tile"><h2>Review weekly notes</h2><button>Open</button></article></section></main>`,
			{ waitUntil: 'load' }
		);
		await expect(
			verifyPageContent(page, 'HubRemindersPage', 1440, {
				target: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
				props: { reminders: [{ id: '1', title: 'Review weekly notes' }] }
			})
		).resolves.toBeUndefined();

		// 2. ProjectDetail without apps[] (omitted by plan on purpose) PASSES
		await page.setContent(
			`<style>.ny{padding:16px}</style>
			<main data-page-slot><section class="ny" data-part="HubProjectDetailPage"><h1>Harness</h1><p>Apps and tools</p></section></main>`,
			{ waitUntil: 'load' }
		);
		await expect(
			verifyPageContent(page, 'HubProjectDetailPage', 1440, {
				target: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
				props: { name: 'Harness', summary: 'Apps and tools' }
			})
		).resolves.toBeUndefined();

		// 3. Plans missing a fixture row title FAILS and names the exact missing text ('expected "Alpha plan"')
		await page.setContent(
			`<style>.ny{padding:16px}.ny-tile{padding:12px}</style>
			<main data-page-slot><section class="ny" data-part="HubPlansPage"><h1>Plans</h1><article class="ny-tile"><p class="ny-q">Other plan</p><button>Open steps</button></article></section></main>`,
			{ waitUntil: 'load' }
		);
		await expect(
			verifyPageContent(page, 'HubPlansPage', 1440, {
				target: 'packages/reports/src/built/pages/HubPlansPage.svelte',
				props: { plans: [{ id: '1', title: 'Alpha plan' }] }
			})
		).rejects.toThrow(/expected "Alpha plan"/);

		// 4. PlanCard with <p class="ny-q">Alpha plan</p> PASSES both verifyPageContent and eye checks
		await page.setContent(
			SANS_FONT_STYLE +
				`<style>.ny{padding:16px}.ny-tile{width:240px;padding:12px;border:1px solid #ccc}</style>
			<main data-page-slot><section class="ny" data-part="HubPlansPage"><h1>Plans</h1><article class="hx-card ny-tile"><p class="ny-q">Alpha plan</p><button>Open steps</button></article></section></main>`,
			{ waitUntil: 'load' }
		);
		await expect(
			verifyPageContent(page, 'HubPlansPage', 1440, {
				target: 'packages/reports/src/built/pages/HubPlansPage.svelte',
				props: { plans: [{ id: '1', title: 'Alpha plan' }] }
			})
		).resolves.toBeUndefined();
		const plansSnap = await collectRenderedDomSnapshot(page, 'HubPlansPage', false);
		expect(auditRenderedDomIssues(plansSnap)).toEqual([]);
	} finally {
		await page.close();
	}
});

test('captureUiPart attaches captured screenshots on failure and saveFailedUiPartShots persists them', async () => {
	const { existsSync, mkdtempSync, rmSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
	const { captureUiPart, saveFailedUiPartShots } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPartCapture'
	);
	const page = await browser.newPage();
	const dir = mkdtempSync(join(tmpdir(), 'failed-shots-'));
	try {
		await page.route('**/*', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<div data-part="Other">Rendered failure</div>' })
		);
		let caught: (Error & { failedShots?: Array<{ width: number; height: number; bytes: Buffer; sha256: string }> }) | undefined;
		try {
			await captureUiPart(page, 'HubPlansPage', false, undefined, 'populated');
		} catch (err) {
			caught = err as typeof caught;
		}
		expect(caught?.failedShots?.length).toBe(3);
		const saved = saveFailedUiPartShots(dir, caught!.failedShots!, 'HubPlansPage', 'populated');
		expect(saved.length).toBe(3);
		for (const file of saved) expect(existsSync(file)).toBe(true);
	} finally {
		await page.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test('hard-fails clipped card buttons, overflowing commit text, placeholder card title, empty circles, and hardcoded count/date literals', async () => {
	// 1. Plans on phone: card clips Open steps button vertically (scrollHeight > clientHeight)
	const clippedCard = await auditHtml(
		`<style>.ny{padding:16px}.ny-tile{width:200px;height:80px;overflow:hidden;border:1px solid #ccc;padding:12px}</style>
		<main class="ny" data-part="HubPlansPage"><h1>Plans</h1>
			<article class="hx-card ny-tile"><p class="ny-q">Alpha plan</p><p>Line 1</p><p>Line 2</p><button style="margin-top:40px">Open steps</button></article>
		</main>`,
		'HubPlansPage',
		{ viewport: { width: 390, height: 844 } }
	);
	expect(clippedCard.some((i) => /overflow|clip|outside/i.test(i))).toBe(true);

	// 2. Projects on phone: long commit text runs out of the card horizontally
	const overflowText = await auditHtml(
		`<style>.ny{padding:16px}.ny-tile{width:180px;padding:12px;border:1px solid #ccc}.commit{white-space:nowrap;width:300px}</style>
		<main class="ny" data-part="HubProjectsPage"><h1>Projects</h1>
			<article class="hx-card ny-tile"><h2>Harness</h2><p class="commit">commit-abcdef1234567890abcdef1234567890</p><button>Open</button></article>
		</main>`,
		'HubProjectsPage',
		{ viewport: { width: 390, height: 844 } }
	);
	expect(overflowText.some((i) => /overflow|outside/i.test(i))).toBe(true);

	// 3. Placeholder 'No screenshot yet' used as card title -> fails
	const placeholderTitle = await auditHtml(
		`<style>.ny{padding:16px}.ny-tile{width:240px;padding:12px;border:1px solid #ccc}</style>
		<main class="ny" data-part="HubProjectsPage"><h1>Projects</h1>
			<article class="hx-card ny-tile"><h2>No screenshot yet</h2><button>Open</button></article>
		</main>`,
		'HubProjectsPage'
	);
	expect(placeholderTitle.some((i) => /placeholder|title/i.test(i))).toBe(true);

	// 4. Empty circle (.avatar) with background and empty text -> fails
	const emptyCircle = await auditHtml(
		`<style>.ny{padding:16px}.avatar{display:inline-flex;width:28px;height:28px;border-radius:50%;background:#f3c33b}</style>
		<main class="ny" data-part="HubAgentsPage"><h1>Agents</h1><span class="avatar"></span></main>`,
		'HubAgentsPage'
	);
	expect(emptyCircle.some((i) => /empty optional element/i.test(i))).toBe(true);

	// 5. Hardcoded data literals ('Four tasks', 'Fri 11 Dec') in static Svelte template -> fails at code-part
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
	const plan = {
		version: 1 as const,
		target: 'HubTasksPage',
		kind: 'page' as const,
		needs: 'Tasks',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				label: 'Tasks',
				selector: '.ny-grid',
				component: pagePath,
				prop: 'tasks',
				factory: 'ReadTasks',
				step: 'read-tasks',
				port: 'tasks',
				module: 'ReadTasks',
				moduleSha256: null,
				definitionSha256: null,
				apiRequest: 'GET /api/tasks'
			}
		],
		states: [{ name: 'populated', when: 'loaded', shows: 'tasks' }],
		components: [],
		issues: []
	};
	const reused = new Set([
		'packages/reports/src/built/components/PageHeading.svelte',
		'packages/reports/src/built/components/TaskCard.svelte'
	]);
	const withLiterals = `<script lang="ts">import type { HubTasksPageProps } from './HubTasksPage.types'; import PageHeading from '../components/PageHeading.svelte'; import TaskCard from '../components/TaskCard.svelte'; let { tasks = [] }: HubTasksPageProps = $props();</script><PageHeading title="Tasks" /><p>Four tasks · Fri 11 Dec</p><ul class="ny-grid" data-field="tasks">{#each tasks as row (row.id)}<li><TaskCard task={row} /></li>{/each}</ul>`;
	const litIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: withLiterals }] }), undefined, undefined, reused);
	expect(litIssues.some((m) => /Four tasks/i.test(m))).toBe(true);
	expect(litIssues.some((m) => /Fri 11 Dec/i.test(m))).toBe(true);
});

test('TaskDetail error state: error notice with Retry passes, blank data card fails, and build prompt requires no blank data card on loading/empty/error', async () => {
	const { buildInstructions } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRunPrompts'
	);
	// Proper error notice (no blank data card) passes hard DOM eye checks
	const noticeOk = await auditHtml(
		`<style>.ny{padding:24px}.ny-notice{padding:16px;border:1px solid #d5d0c0;background:#fff;border-radius:12px}</style>
		<main class="ny" data-part="HubTaskDetailPage">
			<h1>Task unavailable</h1>
			<div class="ny-notice" role="alert"><p>Could not load task details.</p><button>Retry</button></div>
		</main>`,
		'HubTaskDetailPage'
	);
	expect(noticeOk).toEqual([]);

	// Blank data card on error state fails hard DOM eye checks
	const blankCardFail = await auditHtml(
		`<style>.ny{padding:24px}.ny-task-card{padding:16px;border:1px solid #d5d0c0;background:#fff}</style>
		<main class="ny" data-part="HubTaskDetailPage">
			<h1>Task unavailable</h1>
			<article class="hx-card ny-task-card"><span>Current work</span><h2></h2><button>Open chat</button></article>
		</main>`,
		'HubTaskDetailPage'
	);
	expect(blankCardFail.some((i) => /card without a title/i.test(i))).toBe(true);

	const prompt = buildInstructions(
		{
			version: 1,
			target: 'HubTaskDetailPage',
			kind: 'page',
			needs: 'TaskDetail',
			inventory: [],
			bindings: [],
			states: [{ name: 'error', when: 'failed', shows: 'error notice' }],
			components: [],
			issues: []
		},
		false
	);
	expect(prompt).toContain('no blank data card');
});

test('TaskDetail 000908 regression: verifyUi rejects duplicate raw <h1> alongside <PageHeading> and accepts fallback title expression forwarding', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const pagePath = 'packages/reports/src/built/pages/HubTaskDetailPage.svelte';
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const fieldBinding = (prop: string, label: string, selector: string) => ({
		kind: 'field' as const,
		selector,
		label,
		component: pagePath,
		prop,
		factory: 'ReadTaskDetail',
		step: 'read-task-detail',
		port: prop,
		route: null,
		apiRequest: 'GET /api/tasks/:id',
		module: 'ReadTaskDetail.read-task-detail',
		moduleSha256: null,
		definitionSha256: null
	});
	const plan = {
		version: 1 as const,
		target: 'HubTaskDetailPage',
		kind: 'page' as const,
		model: 'test',
		inventory: [],
		bindings: [
			fieldBinding('taskTitle', 'Task title', 'h1'),
			fieldBinding('status', 'Status', 'span.status'),
			fieldBinding('project', 'Project', 'span.project')
		],
		states: [{ name: 'populated', when: 'loaded', shows: 'task details' }],
		components: [
			{ component: pagePath, actions: [], fields: ['taskTitle -> ReadTaskDetail.read-task-detail', 'status -> ReadTaskDetail.read-task-detail', 'project -> ReadTaskDetail.read-task-detail'], missingFactories: [] },
			{ component: headingPath, actions: [], fields: ['title -> ui-local.title'], missingFactories: [] }
		],
		issues: []
	};
	const reused = new Set([headingPath]);

	// Bad (TaskDetail 000908): composes <PageHeading> AND renders a duplicate raw <h1>
	const dupSource = `<script lang="ts">
import type { HubTaskDetailPageProps } from './HubTaskDetailPage.types';
import PageHeading from '../components/PageHeading.svelte';
let { taskTitle = '', status = '', project = '' }: HubTaskDetailPageProps = $props();
</script>
<main class="ny" data-part="HubTaskDetailPage">
	<PageHeading title={taskTitle || status || 'Task'} subtitle={project} countLabel={status} />
	<h1 data-field="taskTitle">{taskTitle}</h1>
</main>
<style>.ny { padding: 24px; }</style>`;
	const dupIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: dupSource }] }), undefined, undefined, reused);
	expect(dupIssues.some((i) => /PageHeading.*already renders.*<h1>/i.test(i))).toBe(true);

	// Good: composes <PageHeading title={taskTitle || status || 'Task'} ... /> with NO second <h1>
	const cleanSource = `<script lang="ts">
import type { HubTaskDetailPageProps } from './HubTaskDetailPage.types';
import PageHeading from '../components/PageHeading.svelte';
let { taskTitle = '', status = '', project = '' }: HubTaskDetailPageProps = $props();
</script>
<main class="ny" data-part="HubTaskDetailPage">
	<PageHeading title={taskTitle || status || 'Task'} subtitle={project} countLabel={status} />
</main>
<style>.ny { padding: 24px; }</style>`;
	const cleanIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: cleanSource }] }), undefined, undefined, reused);
	expect(cleanIssues).toEqual([]);
});

test('NeedsYouAnswer 002350 & TaskDetail 002355 regressions: enforce PageHeading presence/title, merge child fixtureProps, surface exact script line/reason, and use high effort on repairs', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const { populatedPartFixture } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunCallFactory'
	);
	const { repairUiCode } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiPrompt'
	);
	const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const plan = {
		version: 1 as const,
		target: 'HubNeedsYouAnswerPage',
		kind: 'page' as const,
		model: 'test',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				selector: 'p.ny-summary',
				label: 'Question',
				component: pagePath,
				prop: 'question',
				factory: 'ReadOpenAsks',
				step: 'read-open-asks',
				port: 'asks',
				route: null,
				apiRequest: 'GET /api/needs-you',
				module: 'ReadOpenAsks.read-open-asks',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'loaded',
				shows: 'ask',
				fixtureProps: {
					[pagePath]: { question: 'Approve layout?' },
					[headingPath]: { title: 'Layout choice for Sam Example' }
				}
			}
		],
		components: [
			{ component: pagePath, actions: [], fields: ['question -> ReadOpenAsks.read-open-asks'], missingFactories: [] },
			{ component: headingPath, actions: [], fields: ['title -> ReadOpenAsks.read-open-asks'], missingFactories: [] }
		],
		issues: []
	};
	const reused = new Set([headingPath]);

	// 1a. Missing <PageHeading> when plan includes PageHeading -> caught at code-part
	const missingHeadingSrc = `<script lang="ts">
import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';
let { question = '' }: HubNeedsYouAnswerPageProps = $props();
</script>
<main class="ny" data-part="HubNeedsYouAnswerPage"><p data-field="question">{question}</p></main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const missingIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: missingHeadingSrc }] }), undefined, undefined, reused);
	expect(missingIssues.some((i) => /PageHeading/i.test(i) && /exactly one/i.test(i))).toBe(true);

	// 1b. populatedPartFixture merges PageHeading.title into page props when page declares title
	const pageWithTitleSrc = `<script lang="ts">
import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';
import PageHeading from '../components/PageHeading.svelte';
let { question = '', title = '' }: HubNeedsYouAnswerPageProps = $props();
</script>
<main class="ny" data-part="HubNeedsYouAnswerPage"><PageHeading {title} /><p data-field="question">{question}</p></main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const bundle = JSON.stringify({ files: [{ path: pagePath, content: pageWithTitleSrc }] });
	const pop = populatedPartFixture({ uiWiring: plan }, 'HubNeedsYouAnswerPage', pagePath, 'a'.repeat(64), bundle);
	expect((pop?.visualFixture?.props as Record<string, unknown>)?.title).toBe('Layout choice for Sam Example');

	// 2. TaskDetail 002355: helper function / const in <script> names exact line & snippet, never opaque "hand-written glue"
	const glueSrc = `<script lang="ts">
import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';
let { question = '' }: HubNeedsYouAnswerPageProps = $props();
function formatDate(v: string) { return v; }
</script>
<main class="ny" data-part="HubNeedsYouAnswerPage"><p data-field="question">{question}</p></main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const glueIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: glueSrc }] }), undefined, undefined, reused);
	expect(glueIssues.some((i) => /Line \d+/i.test(i) && /formatDate/.test(i))).toBe(true);
	expect(glueIssues.some((i) => /hand-written glue/i.test(i))).toBe(false);

	// 3. repairUiCode passes attempt index (0 for initial, 1+ for repairs) so Hydrogen repairs can elevate to effort=high
	const attempts: number[] = [];
	await repairUiCode(
		'base',
		async (_prompt, attempt) => {
			attempts.push(attempt);
			return { output: {}, issues: attempt === 0 ? ['err'] : [] };
		},
		2
	);
	expect(attempts).toEqual([0, 1]);
});

test('Projects 003731 & Scheduled 003729 regressions: fail narrow 1-letter-per-line card values and low-contrast nested child button, pass normal wrapped paragraphs', async () => {
	// 1. Projects 003731: values squeezed into a 14px column wrap one letter per line -> MUST FAIL
	const narrowFail = await auditHtml(
		`<style>
			.ny{padding:24px}
			.card{width:320px;padding:16px;background:#fff;border:1px solid #d5d0c0}
			.meta{display:grid;grid-template-columns:280px 14px}
			.val{font-size:14px;line-height:18px;overflow-wrap:anywhere;word-break:break-word}
		</style>
		<main class="ny" data-part="HubProjectsPage">
			<h1>Projects</h1>
			<article class="card"><h2>Reports Portal</h2><div class="meta"><span>Owner</span><span class="val">sam-example</span></div></article>
		</main>`,
		'HubProjectsPage'
	);
	expect(narrowFail.some((i) => /narrow|wrapped/i.test(i) && /sam-example/.test(i) && /\d+px/.test(i))).toBe(true);

	// 2. Normal 3-line paragraph in a 280px card -> MUST PASS (zero false alarm)
	const normalWrapOk = await auditHtml(
		`<style>
			.ny{padding:24px}
			.card{width:280px;padding:16px;background:#fff;border:1px solid #d5d0c0}
			.desc{font-size:14px;line-height:20px;margin:8px 0 0}
		</style>
		<main class="ny" data-part="HubProjectsPage">
			<h1>Projects</h1>
			<article class="card"><h2>Reports Portal</h2><p class="desc">A normal multi-line description that wraps cleanly at word boundaries across three readable lines inside a standard card.</p></article>
		</main>`,
		'HubProjectsPage'
	);
	expect(normalWrapOk).toEqual([]);

	// 3. Scheduled 003729: nested child card button with dark #0d1a26 text on #755200 -> MUST FAIL contrast check
	const contrastFail = await auditHtml(
		`<style>
			.ny{padding:24px}
			.card{width:320px;padding:16px;background:#fff;border:1px solid #d5d0c0}
			.open-chat{background:#755200;color:#0d1a26;padding:8px 14px;border:0;border-radius:999px;font-size:14px}
		</style>
		<main class="ny" data-part="HubScheduledPage">
			<h1>Scheduled</h1>
			<article class="card" data-part="ScheduledCard"><h2>Morning sync</h2><button class="open-chat" type="button">Open chat</button></article>
		</main>`,
		'HubScheduledPage'
	);
	expect(contrastFail.some((i) => /Low text contrast.*Open chat/i.test(i))).toBe(true);
});

test('TaskDetail 010842 heading alignment: leading glyph/avatar row aligns by row left edge; without glyph h1 left must still match card', async () => {
	// 1. With leading glyph directly before <h1> in the same row, row left (24px) matches card left (24px) -> PASSES even though <h1> itself is at 77px (+53px)
	const withGlyphOk = await auditHtml(
		`<style>
			.ny{padding:24px}
			.row{display:flex;align-items:center;gap:13px;margin-bottom:20px}
			.glyph{width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
			.eyebrow{display:block;font-size:11px}
			h1{margin:0;font-size:28px;line-height:1.2}
			.card{padding:16px;background:#fff;border:1px solid #d5d0c0}
		</style>
		<main class="ny" data-part="HubTaskDetailPage">
			<div class="row">
				<span class="glyph ny-glyph--mark"><svg data-brand-mark="modular-h" width="22" height="22" viewBox="0 0 32 32"><rect width="10" height="10"/></svg></span>
				<div><span class="eyebrow">Harness</span><h1>Check tablet layout</h1></div>
			</div>
			<article class="card"><h2>Current work</h2><p>Checking navigation at 768px</p></article>
		</main>`,
		'HubTaskDetailPage'
	);
	expect(withGlyphOk).toEqual([]);

	// 2. Without a leading glyph, an <h1> indented 53px right of the card -> MUST STILL FAIL
	const withoutGlyphFail = await auditHtml(
		`<style>
			.ny{padding:24px}
			h1{margin:0 0 20px 53px;font-size:28px;line-height:1.2}
			.card{padding:16px;background:#fff;border:1px solid #d5d0c0}
		</style>
		<main class="ny" data-part="HubTaskDetailPage">
			<h1>Check tablet layout</h1>
			<article class="card"><h2>Current work</h2><p>Checking navigation at 768px</p></article>
		</main>`,
		'HubTaskDetailPage'
	);
	expect(withoutGlyphFail.some((i) => /Heading alignment mismatch/i.test(i))).toBe(true);
});

test('ProjectDetail 010843 regressions: code-part checks state fixtureProps types against page $props, allows formatTime/timeLabel, and rejects .slice(0,10)/toISOString/raw *At', async () => {
	const { verifyUi } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringSource'
	);
	const { buildInstructions } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringRunPrompts'
	);
	const pagePath = 'packages/reports/src/built/pages/HubProjectDetailPage.svelte';
	const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';
	const plan = {
		version: 1 as const,
		target: 'HubProjectDetailPage',
		kind: 'page' as const,
		model: 'test',
		inventory: [],
		bindings: [
			{
				kind: 'field' as const,
				selector: 'dl.hx-detail-list',
				label: 'Project',
				component: pagePath,
				prop: 'project',
				factory: 'ReadProject',
				step: 'read-project',
				port: 'project',
				route: null,
				apiRequest: 'GET /api/projects/:projectId',
				module: 'ReadProject.read-project',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'loaded',
				shows: 'project',
				fixtureProps: {
					[pagePath]: {
						project: {
							id: 'p1',
							name: 'Harbor Console',
							createdAt: '2026-12-13T09:00:00.000Z'
						}
					},
					[headingPath]: { title: 'Harbor Console' }
				}
			},
			{
				name: 'empty',
				when: 'missing',
				shows: 'empty notice',
				fixtureProps: {
					[pagePath]: { project: null },
					[headingPath]: { title: 'Project details' }
				}
			}
		],
		components: [
			{ component: pagePath, actions: [], fields: ['project -> ReadProject.read-project'], missingFactories: [] },
			{ component: headingPath, actions: [], fields: ['title -> ReadProject.read-project'], missingFactories: [] }
		],
		issues: []
	};
	const reused = new Set([headingPath]);

	// 1. Non-null project type + raw createdAt.slice(0, 10) -> BOTH caught locally in code-part!
	const badSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
let { project = {} }: { project: { id: string; name: string; createdAt: string } } = $props();
</script>
<main class="ny" data-part="HubProjectDetailPage">
	<PageHeading title={project?.name || 'Project details'} />
	<dl data-field="project"><dd>{project.createdAt.slice(0, 10)}</dd></dl>
</main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const badIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: badSrc }] }), undefined, undefined, reused);
	expect(badIssues.some((i) => /empty/i.test(i) && /project/.test(i) && /null/i.test(i))).toBe(true);
	expect(badIssues.some((i) => /slice\(0,\s*10\)|timeLabel|formatTime/i.test(i))).toBe(true);

	// 2. Raw {project.createdAt} without formatter -> caught locally in code-part!
	const rawIsoSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
let { project = null }: { project?: { id: string; name: string; createdAt: string } | null } = $props();
</script>
<main class="ny" data-part="HubProjectDetailPage">
	<PageHeading title={project?.name || 'Project details'} />
	{#if project}<dl data-field="project"><dd>{project.createdAt}</dd></dl>{/if}
</main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const rawIsoIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: rawIsoSrc }] }), undefined, undefined, reused);
	expect(rawIsoIssues.some((i) => /createdAt/.test(i) && /timeLabel|formatTime/i.test(i))).toBe(true);

	// 3. Clean nullable project + timeLabel(project.createdAt) -> PASSES!
	const cleanSrc = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import { timeLabel } from '$reports/helpers/strings/formatTime';
let { project = null }: { project?: { id: string; name: string; createdAt: string } | null } = $props();
</script>
<main class="ny" data-part="HubProjectDetailPage">
	<PageHeading title={project?.name || 'Project details'} />
	{#if project}<dl data-field="project"><dd>{timeLabel(project.createdAt)}</dd></dl>{/if}
</main>
<style>.ny{padding:24px}dl{display:flex;flex-direction:column}</style>`;
	const cleanIssues = verifyUi(plan, JSON.stringify({ files: [{ path: pagePath, content: cleanSrc }] }), undefined, undefined, reused);
	expect(cleanIssues).toEqual([]);

	// 4. First prompt names nullable page props and formatTime/timeLabel import & call
	const prompt = buildInstructions(plan as never, false);
	expect(prompt).toContain('$reports/helpers/strings/formatTime');
	expect(prompt).toContain('timeLabel(');
	expect(prompt).toMatch(/nullable.*project/i);
});
