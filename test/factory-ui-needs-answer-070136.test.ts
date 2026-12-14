import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { UI_SCREENSHOT_HOST } from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import {
	captureAndVerifyUiPlanStates,
	resolveReachForTarget,
	type UiStateRenderRequest
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const codeSha256 = 'a'.repeat(64);
const planSha256 = 'b'.repeat(64);
const planCommit = '6c716b8b5c5aa4acaba9e51a167c88b110949f92';

const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
const formPath = 'packages/reports/src/built/components/AskAnswerForm.svelte';
const headingPath = 'packages/reports/src/built/components/PageHeading.svelte';

function make070136Plan() {
	const populatedAsk = {
		id: 'ask-1',
		itemId: 'item-1',
		agentId: 'agent-1',
		title: 'Approve the release plan',
		question: 'Should we approve the release plan for the next build?',
		options: [
			{ label: 'Approve plan', effect: 'Approves the plan', recommended: true },
			{ label: 'Ask for changes', effect: 'Requests changes' }
		],
		confirm: 'deploy'
	};
	const populatedForm = {
		question: populatedAsk.question,
		options: populatedAsk.options,
		confirm: 'deploy'
	};
	return {
		uiWiring: {
			bindings: [
				{ kind: 'route', selector: 'a#pg-needs-you', component: pagePath, prop: 'needsYou' },
				{ kind: 'field', selector: 'main', component: pagePath, prop: 'ask' },
				{ kind: 'field', selector: 'ul.ask-options, [role="radio"]', component: formPath, prop: 'options' },
				{ kind: 'field', selector: 'p.ask-question', component: formPath, prop: 'question' },
				{ kind: 'field', selector: 'h1', component: headingPath, prop: 'title' },
				{ kind: 'action', selector: 'button#pg-submit-answer', component: pagePath, prop: 'submitAnswer' }
			],
			states: [
				{
					name: 'empty',
					when: 'ask is null from ReadOpenAsks',
					shows: 'PageHeading title Question not found, one sentence, back link to /needs-you, no form',
					fixtureProps: {
						[pagePath]: { ask: null },
						[formPath]: { question: '', options: [], confirm: null },
						[headingPath]: { title: 'Question not found' }
					}
				},
				{
					name: 'populated',
					when: 'ask with confirm deploy loaded, selected null, phase idle',
					shows: 'Title, question, options, submit disabled',
					fixtureProps: {
						[pagePath]: { ask: populatedAsk },
						[formPath]: populatedForm,
						[headingPath]: { title: populatedAsk.title }
					}
				},
				{
					name: 'selected',
					when: 'ask loaded, first radio option selected via [role=radio] nth 0',
					shows: 'First option aria-checked true, submit enabled',
					fixtureProps: {
						[pagePath]: { ask: populatedAsk },
						[formPath]: populatedForm,
						[headingPath]: { title: populatedAsk.title }
					},
					reach: {
						clicks: [{ selector: '[role="radio"]', nth: 0 }],
						expectedActionCalls: 0,
						expectDisabledBefore: ['button#pg-submit-answer']
					}
				}
			]
		}
	};
}

function writeProof(req: UiStateRenderRequest, tag: string) {
	const shots = req.viewports.map((vp) => {
		const bytes = Buffer.concat([syntheticPng(vp.width, vp.height), Buffer.from(tag)]);
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		return {
			width: vp.width,
			height: vp.height,
			bytes,
			sha256,
			fullPage: { width: vp.width, height: vp.height, bytes, sha256 }
		};
	});
	return saveUiPart(req.outDir, shots, {
		part: req.target.part,
		target: req.target.path,
		planSha256: req.planSha256,
		codeSha256: req.codeSha256,
		state: req.state,
		buildId: req.buildId,
		projectId: req.projectId,
		capturedAt: new Date().toISOString(),
		capturedHost: UI_SCREENSHOT_HOST
	});
}

test('070136 NeedsYouAnswer: AskAnswerForm skipped in empty and skips page-owned expectDisabledBefore reach in selected', async () => {
	const plan = make070136Plan();
	const selectedEntry = plan.uiWiring.states[2] as Record<string, unknown>;

	// Page runs selected reach (owns button#pg-submit-answer); child AskAnswerForm must NOT.
	expect(resolveReachForTarget(plan, { part: 'HubNeedsYouAnswerPage', path: pagePath }, 'selected', selectedEntry)).toBe(true);
	expect(resolveReachForTarget(plan, { part: 'AskAnswerForm', path: formPath }, 'selected', selectedEntry)).toBe(false);

	await withTempDir('ui-needs-answer-070136-', async (outDir) => {
		const rendered: Array<{ part: string; state: string; hasReach: boolean }> = [];
		const published = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: [
					{ part: 'AskAnswerForm', path: formPath },
					{ part: 'HubNeedsYouAnswerPage', path: pagePath }
				],
				codeSha256,
				planSha256,
				planCommit,
				plan
			},
			{
				renderState: async (req) => {
					const ps = req.visualFixture.planState as Record<string, unknown> | undefined;
					rendered.push({
						part: req.target.part,
						state: req.state,
						hasReach: Boolean(ps && 'reach' in ps && ps.reach)
					});
					writeProof(req, ps?.reach ? 'after-reach' : 'base');
				}
			}
		);

		// AskAnswerForm skipped in empty (not rendered) and selected (page-owned reach, identical props to populated), while HubNeedsYouAnswerPage IS proven in both.
		expect(published.skippedStates).toEqual([
			{ targetId: 'AskAnswerForm', target: formPath, state: 'empty', reason: 'not rendered in this state' },
			{
				targetId: 'AskAnswerForm',
				target: formPath,
				state: 'selected',
				reason: 'state owned by page (no child-distinct reach or fixtureProps)'
			}
		]);
		expect(rendered.find((r) => r.part === 'AskAnswerForm' && r.state === 'empty')).toBeUndefined();
		expect(rendered.find((r) => r.part === 'HubNeedsYouAnswerPage' && r.state === 'empty')).toBeDefined();

		// selected: AskAnswerForm is skipped as page-owned; HubNeedsYouAnswerPage gets reach (including expectDisabledBefore).
		expect(rendered.find((r) => r.part === 'AskAnswerForm' && r.state === 'selected')).toBeUndefined();
		expect(rendered.find((r) => r.part === 'HubNeedsYouAnswerPage' && r.state === 'selected')?.hasReach).toBe(true);
	});
});

test('child component with empty array in page empty state or explicit notApplicableParts is skipped; standalone component is not', async () => {
	const detailPath = 'packages/reports/src/built/pages/ProjectComponentDetail.svelte';
	const galleryPath = 'packages/reports/src/built/components/ExplorerCaptureGallery.svelte';
	const widgetPath = 'packages/reports/src/built/components/FeedbackWidget.svelte';

	await withTempDir('ui-child-empty-rules-', async (outDir) => {
		const rendered: string[] = [];
		const published = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: [
					{ part: 'ExplorerCaptureGallery', path: galleryPath },
					{ part: 'ProjectComponentDetail', path: detailPath }
				],
				codeSha256,
				planSha256,
				planCommit,
				plan: {
					uiWiring: {
						states: [
							{
								name: 'empty',
								when: 'part is null',
								shows: 'Part not found notice, no gallery',
								fixtureProps: {
									[detailPath]: { part: null },
									[galleryPath]: { items: [] }
								}
							},
							{
								name: 'custom-hidden',
								when: 'custom state hides gallery',
								shows: 'summary only',
								notApplicableParts: ['ExplorerCaptureGallery'],
								fixtureProps: {
									[detailPath]: { part: { name: 'Demo' } },
									[galleryPath]: { items: [{ label: 'ignored' }] }
								}
							},
							{
								name: 'populated',
								when: 'part loaded',
								shows: 'detail and gallery',
								fixtureProps: {
									[detailPath]: { part: { name: 'Demo' } },
									[galleryPath]: { items: [{ label: 'Desktop' }] }
								}
							}
						]
					}
				}
			},
			{
				renderState: async (req) => {
					rendered.push(`${req.target.part}:${req.state}`);
					writeProof(req, req.state);
				}
			}
		);
		expect(published.skippedStates?.map((s) => `${s.targetId}:${s.state}`).sort()).toEqual([
			'ExplorerCaptureGallery:custom-hidden',
			'ExplorerCaptureGallery:empty'
		]);
		expect(rendered).toContain('ProjectComponentDetail:empty');
		expect(rendered).toContain('ExplorerCaptureGallery:populated');
	});

	// Standalone component (no page in fixtureProps) must NOT be skipped even with empty props.
	await withTempDir('ui-standalone-empty-', async (outDir) => {
		const rendered: string[] = [];
		await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: [{ part: 'FeedbackWidget', path: widgetPath }],
				codeSha256,
				planSha256,
				planCommit,
				plan: {
					uiWiring: {
						states: [
							{
								name: 'empty',
								when: 'blank note',
								shows: 'disabled send button',
								fixtureProps: { [widgetPath]: { note: '', items: [] } }
							},
							{
								name: 'populated',
								when: 'note filled',
								shows: 'enabled send button',
								fixtureProps: { [widgetPath]: { note: 'Hello', items: ['a'] } }
							}
						]
					}
				}
			},
			{
				renderState: async (req) => {
					rendered.push(`${req.target.part}:${req.state}`);
					writeProof(req, req.state);
				}
			}
		);
		expect(rendered.sort()).toEqual(['FeedbackWidget:empty', 'FeedbackWidget:populated']);
	});
});
