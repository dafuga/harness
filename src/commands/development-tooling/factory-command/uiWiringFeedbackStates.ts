// @harness-uid u_kw7hf3onif
// Canonical interactive states and typed reach for FeedbackWidget.
// Only `sampleMode` and `path` (from the shell) come from outside; `phase`, `note`, `screenshot`, and `crop` are inner widget state.

const FEEDBACK_COMPONENT = 'packages/reports/src/built/components/FeedbackWidget.svelte';
const SAMPLE_PREVIEW = '/part-previews/sample-page-thumb.webp';

export function isFeedbackWidgetTarget(target: string): boolean {
	return /(?:^|\/)FeedbackWidget(?:\.svelte)?$/.test(target.trim());
}

function props(sampleMode: boolean) {
	return { [FEEDBACK_COMPONENT]: { sampleMode, path: '/preview/tasks' } };
}

export function feedbackWidgetStates() {
	const trigger = { selector: 'button.trigger' };
	const closeBtn = { selector: 'button.close' };
	const noteInput = (text: string) => ({ selector: 'textarea#feedback-note', fill: text });
	const dragCrop = { selector: '.shot', drag: { from: [0.15, 0.2] as [number, number], to: [1.15, 0.7] as [number, number] } };
	const resetBtn = { selector: 'button.reset' };
	const sendBtn = { selector: 'button.btn.btn-send' };
	return [
		{
			name: 'closed',
			when: 'Default shell top-bar state before opening feedback or after closing the sheet',
			shows: 'Top-bar Feedback trigger only (<=640px: icon-only 44x44px, aria-label="Feedback", hiding word so Work/Personal switch stays clear); sheet closed',
			fixtureProps: props(false),
			reach: { clicks: [trigger, closeBtn], expectedActionCalls: 0 }
		},
		{
			name: 'open',
			when: 'User clicks Feedback trigger; capturePage() resolves with a real screenshot before the sheet opens',
			shows: `Send feedback dialog open with captured screenshot (${SAMPLE_PREVIEW}), crop hint, empty Note textarea, single ready notice, Cancel and active Send feedback button; focus trapped inside dialog`,
			fixtureProps: props(false),
			reach: {
				clicks: [trigger],
				action: { prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW },
				expectedActionCalls: 1
			}
		},
		{
			name: 'populated',
			when: 'User opens feedback, capturePage() resolves, and user types a note',
			shows: `Send feedback dialog open with captured screenshot (${SAMPLE_PREVIEW}), drafted note text, single ready notice, Cancel and active Send feedback button`,
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, noteInput('The mobile header overlaps the filter pill.')],
				action: { prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW },
				expectedActionCalls: 1
			}
		},
		{
			name: 'cropped',
			when: 'User drags across the screenshot preview past the right edge (clamped to [0,1]); cropScreenshot() produces the previewed crop',
			shows: 'Crop frame clamped inside the screenshot preview, Reset crop button visible, and preview matching the exact cropScreenshot() PNG to be sent',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, dragCrop],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{ prop: 'cropScreenshot', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 }
				]
			}
		},
		{
			name: 'reset',
			when: 'User drags a crop selection and then clicks Reset crop',
			shows: 'Crop rectangle removed, Reset crop hidden, and full captured screenshot restored in preview',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, dragCrop, resetBtn],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{ prop: 'cropScreenshot', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 }
				]
			}
		},
		{
			name: 'empty',
			when: 'capturePage() resolves to null when opening the sheet and no note has been typed yet',
			shows: 'Send feedback dialog open without a picture, single notice "Screenshot not available", empty Note textarea, and Send feedback disabled until a note is entered',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger],
				actions: [{ prop: 'capturePage', outcome: 'resolves', resolveValue: null, expectedCalls: 1 }],
				expectDisabledAfter: ['button.btn.btn-send']
			}
		},
		{
			name: 'sending',
			when: 'Starting from closed: trigger -> capturePage resolves -> type note -> double-click Send while POST /api/feedback is pending',
			shows: 'Single sending status notice, Send feedback disabled, at most one SubmitFeedback call even on double click, with pathname-only path and exact preview screenshot',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, noteInput('Header spacing is tight on phone.'), { ...sendBtn, doubleClick: true }],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{
						prop: 'submitFeedback',
						outcome: 'pending',
						expectedCalls: 1,
						expectedPayloadKeys: ['screenshot', 'note', 'path'],
						expectedPayloadValues: { screenshot: SAMPLE_PREVIEW, path: '/preview/tasks' }
					}
				],
				expectDisabledAfter: ['button.btn.btn-send']
			}
		},
		{
			name: 'sent',
			when: 'Starting from closed: trigger -> capturePage resolves -> type note -> click Send -> POST /api/feedback resolves',
			shows: 'Single thank-you status notice ("Feedback sent to Chief of Staff."), then closes the sheet and returns focus to the top-bar trigger',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, noteInput('Header spacing is tight on phone.'), sendBtn],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{
						prop: 'submitFeedback',
						outcome: 'resolves',
						expectedCalls: 1,
						expectedPayloadKeys: ['screenshot', 'note', 'path'],
						expectedPayloadValues: { screenshot: SAMPLE_PREVIEW, path: '/preview/tasks' }
					}
				]
			}
		},
		{
			name: 'failed',
			when: 'Starting from closed: trigger -> capturePage resolves -> type note -> click Send -> POST /api/feedback rejects',
			shows: 'Single error alert notice; drafted note and crop selection are retained so the user can retry without losing work',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, noteInput('Retain this note and crop on failure.'), sendBtn],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{
						prop: 'submitFeedback',
						outcome: 'rejects',
						rejectMessage: 'Could not send feedback. Check your connection and try a smaller area.',
						expectedCalls: 1,
						expectedPayloadKeys: ['screenshot', 'note', 'path'],
						expectedPayloadValues: { screenshot: SAMPLE_PREVIEW, path: '/preview/tasks' }
					}
				]
			}
		},
		{
			name: 'escapeCloses',
			when: 'User opens the feedback sheet and presses Escape',
			shows: 'Pressing Escape closes the sheet and returns focus to the top-bar trigger button',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, { selector: 'textarea#feedback-note', press: 'Escape' }],
				actions: [{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 }],
				expectClosedAfter: ['section.sheet'],
				expectFocusedAfter: 'button.topbar-trigger'
			}
		},
		{
			name: 'sample',
			when: 'Hub is running in Sample mode (sampleMode=true) and user opens feedback',
			shows: 'Single Sample mode notice ("Sample mode: Preview only — nothing will be sent.") and Send feedback disabled with that reason; zero requests sent',
			fixtureProps: props(true),
			reach: {
				clicks: [trigger],
				expectedActionCalls: 0,
				expectDisabledAfter: ['button.btn.btn-send']
			}
		},
		{ name: 'loading', notApplicable: 'Capture and submission phases are inner widget state (capturing and sending)' },
		{ name: 'error', notApplicable: 'Submission failure is modeled directly by the failed state with reach' },
		{ name: 'disabled', notApplicable: 'Disabled send conditions are covered by empty, sending, and sample states' },
		{ name: 'offline', notApplicable: 'Network failure on send is handled by the failed state with note and crop retained' },
		{ name: 'pending approval', notApplicable: 'SubmitFeedback posts directly to Chief of Staff with no approval step' }
	];
}
