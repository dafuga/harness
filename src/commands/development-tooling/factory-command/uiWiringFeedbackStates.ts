// @harness-uid u_kw7hf3onif
// Canonical interactive states and typed reach for FeedbackWidget.

const FEEDBACK_COMPONENT = 'packages/reports/src/built/components/FeedbackWidget.svelte';
const SAMPLE_PNG =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export function isFeedbackWidgetTarget(target: string): boolean {
	return /(?:^|\/)FeedbackWidget(?:\.svelte)?$/.test(target.trim());
}

function props(values: Record<string, unknown>) {
	return { [FEEDBACK_COMPONENT]: values };
}

export function feedbackWidgetStates() {
	const trigger = { selector: 'button.trigger' };
	const sendBtn = { selector: 'button.btn.btn-send' };
	const resetBtn = { selector: 'button.reset' };
	return [
		{
			name: 'closed',
			when: 'Default shell top-bar state before opening feedback or after closing the sheet',
			shows: 'Compact 44px Feedback trigger in the shell top bar only; modal sheet closed and page area below usable on phone',
			fixtureProps: props({ phase: 'closed', sampleMode: false, note: '', screenshot: null, crop: null }),
			reach: { clicks: [trigger, { selector: 'button.close' }], expectedActionCalls: 0 }
		},
		{
			name: 'open',
			when: 'User clicks Feedback trigger; current page is captured before opening the sheet',
			shows: 'Send feedback dialog open with captured screenshot preview, crop hint, empty Note textarea, single ready notice, Cancel and active Send feedback button; focus trapped inside dialog',
			fixtureProps: props({ phase: 'open', sampleMode: false, note: '', screenshot: SAMPLE_PNG, crop: null }),
			reach: { clicks: [trigger], expectedActionCalls: 0 }
		},
		{
			name: 'populated',
			when: 'User has captured a screenshot and typed a feedback note',
			shows: 'Send feedback dialog open with captured screenshot, drafted note text, single ready notice, Cancel and active Send feedback button',
			fixtureProps: props({
				phase: 'open',
				sampleMode: false,
				note: 'The mobile header overlaps the filter pill.',
				screenshot: SAMPLE_PNG,
				crop: null
			}),
			reach: { clicks: [trigger], expectedActionCalls: 0 }
		},
		{
			name: 'cropped',
			when: 'User drags a crop selection inside the screenshot preview (or uses keyboard crop controls)',
			shows: 'Crop rectangle clamped inside the screenshot preview, Reset crop button visible, and preview matching the exact cropped image to be sent',
			fixtureProps: props({
				phase: 'open',
				sampleMode: false,
				note: 'Cropped region around the clipped label.',
				screenshot: SAMPLE_PNG,
				crop: { x: 0.15, y: 0.2, width: 0.5, height: 0.4 }
			}),
			reach: { clicks: [trigger, resetBtn], expectedActionCalls: 0 }
		},
		{
			name: 'empty',
			when: 'Viewport capture failed when opening the sheet and no note has been typed yet',
			shows: 'Send feedback dialog open without a screenshot, single notice "Screenshot not available", empty Note textarea, and Send feedback disabled until a note is entered',
			fixtureProps: props({ phase: 'open', sampleMode: false, note: '', screenshot: null, crop: null }),
			reach: { clicks: [trigger], expectedActionCalls: 0, expectDisabledBefore: ['button.btn.btn-send'] }
		},
		{
			name: 'sending',
			when: 'User clicks (or double-clicks) Send feedback while POST /api/feedback is in flight',
			shows: 'Single sending status notice, Send feedback disabled, at most one SubmitFeedback call even on double click, with pathname-only path and exact preview screenshot',
			fixtureProps: props({
				phase: 'sending',
				sampleMode: false,
				note: 'Header spacing is tight on phone.',
				screenshot: SAMPLE_PNG,
				crop: null
			}),
			reach: {
				clicks: [{ ...sendBtn, doubleClick: true }],
				action: { prop: 'submitFeedback', outcome: 'pending' },
				expectedActionCalls: 1,
				expectedPayloadKeys: ['screenshot', 'note', 'path']
			}
		},
		{
			name: 'sent',
			when: 'POST /api/feedback resolves',
			shows: 'Single thank-you status notice ("Feedback sent to Chief of Staff."), then closes the sheet and returns focus to the top-bar trigger',
			fixtureProps: props({
				phase: 'sent',
				sampleMode: false,
				note: 'Header spacing is tight on phone.',
				screenshot: SAMPLE_PNG,
				crop: null
			}),
			reach: {
				clicks: [sendBtn],
				action: { prop: 'submitFeedback', outcome: 'resolves' },
				expectedActionCalls: 1,
				expectedPayloadKeys: ['screenshot', 'note', 'path']
			}
		},
		{
			name: 'failed',
			when: 'POST /api/feedback rejects',
			shows: 'Single error alert notice; drafted note and crop selection are retained so the user can retry without losing work',
			fixtureProps: props({
				phase: 'failed',
				sampleMode: false,
				note: 'Retain this note and crop on failure.',
				screenshot: SAMPLE_PNG,
				crop: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 }
			}),
			reach: {
				clicks: [sendBtn],
				action: {
					prop: 'submitFeedback',
					outcome: 'rejects',
					rejectMessage: 'Could not send feedback. Check your connection and try a smaller area.'
				},
				expectedActionCalls: 1,
				expectedPayloadKeys: ['screenshot', 'note', 'path']
			}
		},
		{
			name: 'sample',
			when: 'Hub is running in Sample mode',
			shows: 'Single Sample mode notice ("Sample mode: Preview only — nothing will be sent.") and Send feedback disabled with that reason; zero requests sent',
			fixtureProps: props({
				phase: 'open',
				sampleMode: true,
				note: 'Sample preview note.',
				screenshot: SAMPLE_PNG,
				crop: null
			}),
			reach: { clicks: [trigger], expectedActionCalls: 0, expectDisabledBefore: ['button.btn.btn-send'] }
		},
		{ name: 'loading', notApplicable: 'Capture and submission phases are modeled directly as capturing and sending' },
		{ name: 'error', notApplicable: 'Submission failure is modeled directly by the failed state with reach' },
		{ name: 'disabled', notApplicable: 'Disabled send conditions are covered by empty, sending, and sample states' },
		{ name: 'offline', notApplicable: 'Network failure on send is handled by the failed state with note and crop retained' },
		{ name: 'pending approval', notApplicable: 'SubmitFeedback posts directly to Chief of Staff with no approval step' }
	];
}
