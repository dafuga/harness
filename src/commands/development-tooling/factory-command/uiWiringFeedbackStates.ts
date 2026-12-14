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
			when: 'User clicks Feedback trigger (tested at 1440/768/390); capturePage() resolves before sheet opens',
			shows: 'Viewport-fixed sheet (<=640px: 100vw-32px, own scroll, Cancel/Send visible at bottom, above tabbar/Chief), whole screenshot uncropped, one-line "Screenshot attached" badge, no gap before Note',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger],
				action: { prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW },
				expectedActionCalls: 1
			}
		},
		{
			name: 'populated',
			when: 'User opens feedback, capturePage() resolves, and user types a real-length note',
			shows: 'Open viewport-fixed dialog showing full uncropped screenshot preview, one-line "Screenshot attached" badge, real-length drafted note, and enabled Send feedback button',
			fixtureProps: props(false),
			reach: {
				clicks: [
					trigger,
					noteInput(
						'On phone 390px the filter chips wrap tightly and the top bar spacing between the scope toggle and account avatar needs extra breathing room.'
					)
				],
				action: { prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW },
				expectedActionCalls: 1
			}
		},
		{
			name: 'cropped',
			when: 'User drags across the rendered screenshot preview; dragged region maps 1:1 to the same area of the image',
			shows: 'Whole screenshot visible (top bar not cut off), crop frame mapped 1:1 onto the dragged image region, Reset crop visible, and cropScreenshot receives {x,y,width,height}',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, dragCrop],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{
						prop: 'cropScreenshot',
						outcome: 'resolves',
						resolveValue: SAMPLE_PREVIEW,
						expectedCalls: 1,
						expectedPayloadKeys: ['x', 'y', 'width', 'height']
					}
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
			when: 'Starting from closed (tested at 1440/768/390): trigger -> capturePage -> type real-length note -> Send -> POST /api/feedback resolves',
			shows: 'Clear confirmation notice ("Feedback sent to Chief of Staff."), then closes the sheet and returns focus to the top-bar trigger',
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
			when: 'Starting from closed: trigger -> capturePage resolves -> drag crop -> type note -> click Send -> POST /api/feedback rejects',
			shows: 'Single error alert notice; drafted note and crop selection are retained so the user can retry without losing work',
			fixtureProps: props(false),
			reach: {
				clicks: [trigger, dragCrop, noteInput('Retain this note and crop on failure.'), sendBtn],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{
						prop: 'cropScreenshot',
						outcome: 'resolves',
						resolveValue: SAMPLE_PREVIEW,
						expectedCalls: 1,
						expectedPayloadKeys: ['x', 'y', 'width', 'height']
					},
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
			when: 'Hub is in Sample mode (sampleMode=true): trigger -> type note -> click Send (never renders literal "true" before Feedback)',
			shows: 'Send feedback enabled as soon as note has text even in sample mode; clicking Send makes 0 requests and shows confirmation "Sample mode: nothing was sent"',
			fixtureProps: props(true),
			reach: {
				clicks: [trigger, noteInput('Checking sample mode feedback submission flow.'), sendBtn],
				actions: [
					{ prop: 'capturePage', outcome: 'resolves', resolveValue: SAMPLE_PREVIEW, expectedCalls: 1 },
					{ prop: 'submitFeedback', outcome: 'resolves', expectedCalls: 0 }
				]
			}
		},
		{ name: 'loading', notApplicable: 'Capture and submission phases are inner widget state (capturing and sending)' },
		{ name: 'error', notApplicable: 'Submission failure is modeled directly by the failed state with reach' },
		{ name: 'disabled', notApplicable: 'Disabled send conditions are covered by empty, sending, and sample states' },
		{ name: 'offline', notApplicable: 'Network failure on send is handled by the failed state with note and crop retained' },
		{ name: 'pending approval', notApplicable: 'SubmitFeedback posts directly to Chief of Staff with no approval step' }
	];
}
