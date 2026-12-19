// @harness-uid u_jblqm64oc6
import type { Guide } from './guide.types';

export const buildGuide: Guide = {
	topic: 'build',
	summary: 'Save the approved design, plan from its pictures, and start a tracked build.',
	steps: [
		'Run harness design ui <name> first (page, component and feature remain aliases). Approved designs are saved by exact name and revision; the plan command requires this manifest.',
		'Run harness plan ui <name> to find its saved design and infer data needs, page sections and shared controls. The receipt records the pictures, planning calls and actual cost.',
		'Run harness build ui <name> (optionally with --kind page|component|feature) to build from the approved plan. Run a --dry-run in a Git checkout to resolve a target at HEAD.',
		'A live request records the inventory at build/<item>:build.json. Fetch that branch to read the same receipt from another checkout. Use the full tracker ID returned by the command.',
		'Start an offline run with --mock. Save the item ID printed in the JSON receipt.',
		'Read status or continue the item. To exercise an approval in the offline tracker, pass its ID to --mock-review on continue.'
	],
	rules: [
		'The inventory lists committed component contracts and design canvases. A canvas entry alone does not establish design approval.',
		'Offline runs use fixture actors and local receipts. Their reported cost is zero. Only feature runs and runs with --video include a video fixture.',
		'Use --mock or HARNESS_BUILD_MOCK=1 in an isolated environment. Production destinations are refused.'
	],
	antiPatterns: ['Treating fixture tester or video results as evidence from a real build.'],
	exampleCommands: [
		'harness design ui HubListDetailPage',
		'harness plan ui HubListDetailPage',
		'harness build ui Lists --goal "Review the single list view" --dry-run',
		'harness build ui Picker --kind component --goal "Add a disabled state" --from picker-demo --mock',
		'harness build continue picker-demo --mock --mock-review picker-demo',
		'harness build status picker-demo --mock --json'
	]
};
