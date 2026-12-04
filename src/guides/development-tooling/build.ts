// @harness-uid u_jblqm64oc6
import type { Guide } from './guide.types';

export const buildGuide: Guide = {
	topic: 'build',
	summary: 'Save the approved design, plan from its pictures, and start a tracked build.',
	steps: [
		'Run harness plan page <name> to find its saved design and infer data needs, page sections and shared controls. The receipt records the pictures, planning calls and actual cost.',
		'Run harness design page <name> first. Approved designs are saved by exact name and revision; the plan command requires this manifest.',
		'Run a dry run in a Git checkout to resolve a component, page or feature at HEAD. Choose a registered ID if the name is ambiguous.',
		'A live request records the inventory at build/<item>:build.json. Fetch that branch to read the same receipt from another checkout. Use the full tracker ID returned by the command.',
		'A page with a published plan is built in dependency waves: parts whose parts below are built run at once (--concurrency, default 12), each attempt reserves --reserve-usd of the budget first, and a wave lands before its parents start. Pass --parts <names> to build a comma-separated subset of parts, and pass --concurrency on build continue to adjust the wave limit.',
		'A built part the pixel and geometry checks fail on visual rows only is shown to an eye reviewer (--eye-model, default claude-sonnet-5-5:high) that judges the design crop beside the built picture blind, at normal viewing size, without the failed rows: only what it holds REAL fails and is retried; TOO STRICT passes, with the rows kept as tolerated. Rows a picture cannot settle, or measured at another screen size than the pictures, are never excused.',
		'Re-judge stored evidence bundles by eye only with harness build eye-review <bundles...>: no rebuild, no browser. It prints a table with totals and writes results.json and flips.html. Pass --disputed for Opus or Fable, and --rows to show the reviewer the failed rows.',
		"A part that failed with its coder turns spent keeps its last candidate as a checkpoint (failure.json names it). When the eye review holds the failure too strict, run harness build adopt <item> --part <name> in the build's tree, on the computer that built it: it restores the candidate, runs the part's declared check with the eye tier on a judge fixed there, records the verdict as a tester row and lands a pass, with no coder turn. A continue or a new build never re-tests a kept candidate: a continue skips the part and a new build pays the coder again. Then harness build continue <item> builds what composes it.",
		'Start an offline run with --mock. Save the item ID printed in the JSON receipt.',
		'A part gets one coder turn and at most one Haiku retry, kept over every continue. A part still failed is marked and handed to the tracker item harness.build.json names as failureDoctor, with its design crop, built picture, verdict, brief, contract and diff. Fix the script, then start a new build to run it again.',
		'Read status or continue the item. To exercise an approval in the offline tracker, pass its ID to --mock-review on continue.'
	],
	rules: [
		'The inventory lists committed component contracts and design canvases. A canvas entry alone does not establish design approval.',
		'Offline runs use fixture actors and local receipts. Their reported cost is zero. Only feature runs and runs with --video include a video fixture.',
		'Use --mock or HARNESS_BUILD_MOCK=1 in an isolated environment. Production destinations are refused.',
		'Rehearse the eye review for free: HARNESS_BUILD_MOCK_EYE=real or too-strict, or eye-review --mock, swaps in a fake reviewer, prints MOCK and calls no model.'
	],
	antiPatterns: ['Treating fixture tester or video results as evidence from a real build.'],
	exampleCommands: [
		'harness plan page HubListDetailPage',
		'harness design page HubListDetailPage',
		'harness build page Lists --goal "Review the single list view" --dry-run',
		'harness build component Picker --goal "Add a disabled state" --from picker-demo --mock',
		'harness build continue picker-demo --mock --mock-review picker-demo',
		'harness build status picker-demo --mock --json',
		'harness build eye-review ~/.local/state/harness/build-failures/<item>/<part> --mock too-strict',
		'harness build adopt <item> --part "Group heading"'
	]
};
