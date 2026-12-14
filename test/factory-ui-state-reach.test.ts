import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	executeStateReach,
	planStateReachIssues,
	type UiStateReach
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import { captureAndVerifyUiPlanStates } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const ORIGIN = 'https://candidate.invalid';
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
let browser: Browser;

beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
const populatedFixture = {
	[pagePath]: {
		ask: {
			id: 'ask-1',
			title: 'Approve production deploy?',
			question: 'Ship v7 to Cloudflare?',
			confirm: 'deploy',
			options: [
				{ label: 'Deploy now', effect: 'Publishes v7', recommended: true },
				{ label: 'Hold', effect: 'Keeps current release' }
			]
		},
		options: [
			{ label: 'Deploy now', effect: 'Publishes v7', recommended: true },
			{ label: 'Hold', effect: 'Keeps current release' }
		]
	}
};

const baseBindings = [
	{ kind: 'field', prop: 'ask', selector: 'main', component: pagePath },
	{ kind: 'field', prop: 'options', selector: 'ul.ask-options', component: pagePath },
	{ kind: 'action', prop: 'submitAnswer', selector: 'button#pg-submit-answer', component: pagePath }
];

test('planStateReachIssues flags user-action state duplicating populated without reach, rejects undeclared selectors, and accepts valid reach', () => {
	const missingReachPlan = {
		bindings: baseBindings,
		states: [
			{ name: 'populated', when: 'ask is loaded', shows: 'form', fixtureProps: populatedFixture },
			{
				name: 'selected',
				when: 'Daniel clicks an answer option tile',
				shows: 'option highlighted',
				fixtureProps: populatedFixture
			}
		]
	};
	const missingIssues = planStateReachIssues(missingReachPlan);
	expect(missingIssues.some((i) => i.includes('State "selected"') && i.includes('no "reach"'))).toBe(true);

	const badSelectorPlan = {
		bindings: baseBindings,
		states: [
			{ name: 'populated', when: 'ask is loaded', shows: 'form', fixtureProps: populatedFixture },
			{
				name: 'selected',
				when: 'Daniel clicks an answer option tile',
				shows: 'option highlighted',
				fixtureProps: populatedFixture,
				reach: { steps: [{ click: 'button.invented' }] }
			}
		]
	};
	expect(
		planStateReachIssues(badSelectorPlan).some((i) => i.includes('not declared in uiWiring.bindings'))
	).toBe(true);

	const validPlan = {
		bindings: baseBindings,
		states: [
			{ name: 'populated', when: 'ask is loaded', shows: 'form', fixtureProps: populatedFixture },
			{
				name: 'selected',
				when: 'Daniel clicks an answer option tile',
				shows: 'option highlighted',
				fixtureProps: populatedFixture,
				reach: { steps: [{ click: 'ul.ask-options' }] }
			},
			{
				name: 'sending',
				when: 'Daniel has confirmed and the submit request is in flight',
				shows: 'sending',
				fixtureProps: populatedFixture,
				reach: {
					steps: [
						{ click: 'ul.ask-options' },
						{ click: 'button#pg-submit-answer' },
						{ click: 'button#pg-submit-answer' }
					],
					stub: { action: 'submitAnswer', outcome: 'pending' }
				}
			}
		]
	};
	expect(stateFixtureIssues(validPlan)).toEqual([]);
});

function needsYouFormHtml(outcome: 'none' | 'pending' | 'resolve' | 'reject'): string {
	return `<!doctype html><html><body>
		<main data-part="HubNeedsYouAnswerPage">
			<h1>Approve production deploy?</h1>
			<ul class="ask-options">
				<li><button type="button" data-opt="1">Deploy now</button></li>
				<li><button type="button" data-opt="2">Hold</button></li>
			</ul>
			<div id="status">idle</div>
			<button id="pg-submit-answer" type="button" disabled>Submit answer</button>
		</main>
		<script>
			window.__harnessActionCalls = 0;
			window.__harnessActionLog = [];
			let selectedOption = null;
			let confirming = false;
			let inFlight = false;
			const submitBtn = document.getElementById('pg-submit-answer');
			const statusEl = document.getElementById('status');
			const submitAnswer = (payload) => {
				window.__harnessActionCalls += 1;
				window.__harnessActionLog.push({ prop: 'submitAnswer', args: [payload] });
				if (${JSON.stringify(outcome)} === 'pending') return new Promise(() => {});
				if (${JSON.stringify(outcome)} === 'reject') return Promise.reject(new Error('Network down'));
				return Promise.resolve({ ok: true });
			};
			for (const btn of document.querySelectorAll('ul.ask-options button')) {
				btn.addEventListener('click', () => {
					selectedOption = Number(btn.getAttribute('data-opt'));
					submitBtn.disabled = false;
					statusEl.textContent = 'selected:' + selectedOption;
				});
			}
			submitBtn.addEventListener('click', async () => {
				if (!selectedOption || inFlight) return;
				if (!confirming) {
					confirming = true;
					submitBtn.textContent = 'Confirm deploy';
					statusEl.textContent = 'confirming';
					return;
				}
				inFlight = true;
				submitBtn.disabled = true;
				statusEl.textContent = 'sending';
				try {
					await submitAnswer({ itemId: 'ask-1', option: selectedOption, confirmed: true });
					statusEl.textContent = 'sent';
				} catch (err) {
					inFlight = false;
					submitBtn.disabled = false;
					statusEl.textContent = 'failed:' + err.message;
				}
			});
		</script>
	</body></html>`;
}

test('executeStateReach drives populated/selected/confirming/sending/sent/failed with stub outcomes, double-click guard, and payload assertions', async () => {
	const cases: Array<{
		state: string;
		outcome: 'none' | 'pending' | 'resolve' | 'reject';
		reach: UiStateReach;
		expectedStatus: string;
	}> = [
		{
			state: 'populated',
			outcome: 'none',
			reach: { clicks: [], expectedActionCalls: 0, expectDisabledBefore: ['button#pg-submit-answer'] },
			expectedStatus: 'idle'
		},
		{
			state: 'selected',
			outcome: 'none',
			reach: { steps: [{ click: 'ul.ask-options' }] },
			expectedStatus: 'selected:1'
		},
		{
			state: 'confirming',
			outcome: 'none',
			reach: { steps: [{ click: 'ul.ask-options' }, { click: 'button#pg-submit-answer' }] },
			expectedStatus: 'confirming'
		},
		{
			state: 'sending',
			outcome: 'pending',
			reach: {
				steps: [
					{ click: 'ul.ask-options' },
					{ click: 'button#pg-submit-answer' },
					{ click: 'button#pg-submit-answer' }
				],
				stub: { action: 'submitAnswer', outcome: 'pending' }
			},
			expectedStatus: 'sending'
		},
		{
			state: 'sent',
			outcome: 'resolve',
			reach: {
				steps: [
					{ click: 'ul.ask-options' },
					{ click: 'button#pg-submit-answer' },
					{ click: 'button#pg-submit-answer' }
				],
				stub: { action: 'submitAnswer', outcome: 'resolve' }
			},
			expectedStatus: 'sent'
		},
		{
			state: 'failed',
			outcome: 'reject',
			reach: {
				steps: [
					{ click: 'ul.ask-options' },
					{ click: 'button#pg-submit-answer' },
					{ click: 'button#pg-submit-answer' }
				],
				stub: { action: 'submitAnswer', outcome: 'reject', error: 'Network down' }
			},
			expectedStatus: 'failed:Network down'
		}
	];

	for (const c of cases) {
		const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
		await context.route('**/*', (route) => {
			const u = new URL(route.request().url());
			if (u.origin === ORIGIN && u.pathname === '/') {
				return route.fulfill({ contentType: 'text/html; charset=utf-8', body: needsYouFormHtml(c.outcome) });
			}
			return route.abort();
		});
		const page = await context.newPage();
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		await executeStateReach(page, 'HubNeedsYouAnswerPage', c.state, c.reach);
		const statusText = await page.locator('#status').innerText();
		expect(statusText).toBe(c.expectedStatus);
		await context.close();
	}
});

test('captureAndVerifyUiPlanStates rejects a state with reach whose screenshots are byte-identical to populated', async () => {
	await withTempDir('ui-reach-identical-', async (outDir) => {
		const planSha256 = 'a'.repeat(64);
		const planCommit = 'b'.repeat(40);
		const codeSha256 = 'c'.repeat(64);
		const plan = {
			uiWiring: {
				states: [
					{ name: 'populated', when: 'loaded', shows: 'form', fixtureProps: populatedFixture },
					{
						name: 'selected',
						when: 'Daniel clicks an option',
						shows: 'selected',
						fixtureProps: populatedFixture,
						reach: { steps: [{ click: 'ul.ask-options' }] }
					}
				]
			}
		};
		const fixedPngs = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
			const bytes = syntheticPng(vp.width, vp.height);
			return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
		});
		await expect(
			captureAndVerifyUiPlanStates(
				{
					root: outDir,
					outDir,
					targets: [{ part: 'HubNeedsYouAnswerPage', path: pagePath }],
					codeSha256,
					planSha256,
					planCommit,
					projectId: 'harness-test',
					plan
				},
				{
					async renderStates(req) {
						for (const { state } of req.states) {
							saveUiPart(req.outDir, fixedPngs, {
								part: req.target.part,
								target: req.target.path,
								planSha256: req.planSha256,
								codeSha256: req.codeSha256,
								state,
								buildId: req.buildId,
								projectId: req.projectId,
								capturedAt: new Date().toISOString(),
								capturedHost: UI_SCREENSHOT_HOST
							});
						}
					}
				}
			)
		).rejects.toThrow(/State "selected" for HubNeedsYouAnswerPage has a reach sequence but rendered identical screenshots to "populated"/);
	});
});

test('validates fill and expectValuesAfter reach steps for ChiefOfStaffWidget typing, sending, sent, and failed states', () => {
		const bindings = [
			{ kind: 'field', prop: 'draft', selector: 'textarea.cos-composer-input' },
			{ kind: 'action', prop: 'onDraftChange', selector: 'textarea.cos-composer-input' },
			{ kind: 'action', prop: 'sendChiefMessage', selector: 'button.cos-send-btn' }
		];
		const okIssues = planStateReachIssues({
			bindings,
			states: [
				{ name: 'populated', when: 'loaded', shows: 'messages', fixtureProps: {} },
				{
					name: 'typing',
					when: 'user types a draft',
					shows: 'draft text with 0 send calls',
					fixtureProps: {},
					reach: {
						clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check release' }],
						expectDisabledBefore: ['button.cos-send-btn'],
						action: { prop: 'sendChiefMessage', outcome: 'resolves' },
						expectedActionCalls: 0,
						expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Check release' }]
					}
				},
				{
					name: 'sending',
					when: 'user clicks Send (including double click)',
					shows: 'pending send with 1 call',
					fixtureProps: {},
					reach: {
						clicks: [
							{ selector: 'textarea.cos-composer-input', fill: 'Check release' },
							{ selector: 'button.cos-send-btn', doubleClick: true }
						],
						expectDisabledBefore: ['button.cos-send-btn'],
						action: { prop: 'sendChiefMessage', outcome: 'pending' },
						expectedActionCalls: 1
					}
				},
				{
					name: 'failed',
					when: 'send fails',
					shows: 'error notice with draft preserved',
					fixtureProps: {},
					reach: {
						clicks: [
							{ selector: 'textarea.cos-composer-input', fill: 'Keep draft' },
							{ selector: 'button.cos-send-btn' }
						],
						expectDisabledBefore: ['button.cos-send-btn'],
						action: { prop: 'sendChiefMessage', outcome: 'rejects', rejectMessage: 'Network error' },
						expectedActionCalls: 1,
						expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep draft' }]
					}
				}
			]
		});
		expect(okIssues).toEqual([]);

		const badIssues = planStateReachIssues({
			bindings,
			states: [
				{
					name: 'failed',
					when: 'send fails',
					shows: 'error',
					fixtureProps: {},
					reach: {
						clicks: [{ selector: 'button.cos-send-btn' }],
						expectValuesAfter: [{ selector: 'textarea.unknown-box', value: 'x' }]
					}
				}
			]
		});
		expect(badIssues.some((i) => i.includes('expectValuesAfter selector "textarea.unknown-box"'))).toBe(true);
});
