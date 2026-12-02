// @harness-uid u_jblqm64oc6
import type { Guide } from './guide.types';

export const buildGuide: Guide = {
	topic: 'build',
	summary: 'Review a module plan, check an approved design, or start a tracked build.',
	steps: [
		'Use --plan for a read-only module map, callers, pictures and estimated costs. Use --verbose or --json for exact unit IDs, source revisions and contract paths.',
		'Use --design to review a committed design and its Tracker approval before implementation.',
		'Run a dry run in a Git checkout to resolve a component, page or feature at HEAD. Choose a registered ID if the name is ambiguous.',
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
		'harness build page HubListDetailPage --plan',
		'harness build page HubListDetailPage --design',
		'harness build page Lists --goal "Review the single list view" --dry-run',
		'harness build component Picker --goal "Add a disabled state" --from picker-demo --mock',
		'harness build continue picker-demo --mock --mock-review picker-demo',
		'harness build status picker-demo --mock --json'
	]
};
