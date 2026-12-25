// @harness-uid u_lx2pejcvnu
/** Cheap root-help metadata, checked against every actual command registration. */
export const commandHelp = [
	plainHelp('codex', 'Local experimental Codex compatibility gateway.'),
	plainHelp('provider', 'Open the installed provider sign-in tools.'),
	plainHelp('harbor', 'Use Harbor capabilities from its installed CLI and SDK.'),
	plainHelp('plan', 'Plan a page, component, feature or factory from its approved designs.'),
	plainHelp('build', 'Design, review and build a page, component or feature.'),
	plainHelp('test', 'Shared E2E and offline tests.', 'test [options] [page]'),
	plainHelp('serve', 'Keep the local Harness test pool and built Hub preview ready.'),
	plainHelp('benchmark', 'Compare subagents against fixed component contracts.'),
	plainHelp('resources', 'Shared CPU and memory admission for managed work.'),
	plainHelp('jobs', 'Record job durations and estimate queued work.'),
	plainHelp('analytics', 'Query durable local cross-project Harness history.'),
	plainHelp(
		'activity',
		'What this repository is doing: recent work, checkouts and registered agents.'
	),
	plainHelp('projects', 'Read local Harness project cards.'),
	{
		name: 'report',
		signature: 'report [args...]',
		description: 'Record media reports and serve the website.',
		term: 'report [args...]',
		aliases: []
	},
	plainHelp('new', 'Create a new Harness project.'),
	{
		name: 'generate',
		signature: 'generate',
		description: 'Generate Harness code.',
		term: 'generate|g',
		aliases: ['g']
	},
	{
		name: 'info',
		signature: 'info <topic>',
		description: 'Show static Harness guidance for adding code.',
		term: 'info [options] <topic>',
		aliases: []
	},
	plainHelp('loop', 'Define and trace verifiable agent work loops.'),
	{
		name: 'units',
		signature: 'units',
		description: 'Maintain the unit registry: stable identities, contracts and the source graph.',
		term: 'units',
		aliases: []
	},
	{
		name: 'contracts',
		signature: 'contracts',
		description: 'Read, search, diff and trace stored contracts without opening source.',
		term: 'contracts [options]',
		aliases: []
	},
	plainHelp(
		'optimize',
		'Make factories cheaper and faster over time without lowering their proof.'
	),
	{
		name: 'impact',
		signature: 'impact',
		description: 'Report the units, tests and scenarios a change affects, across base and head.',
		term: 'impact [options]',
		aliases: []
	},
	plainHelp('kernel', 'Prove, measure and serve the impact kernel across its runtimes.'),
	plainHelp(
		'scenarios',
		'Inspect scenario contracts: states, viewports, tests and required evidence.'
	),
	{
		name: 'explain',
		signature: 'explain',
		description: 'Record why each changed function or unit changed, and what was tried.',
		term: 'explain',
		aliases: []
	},
	{
		name: 'budget',
		signature: 'budget',
		description: 'Frozen size, complexity and performance limits, changed only by recorded review.',
		term: 'budget',
		aliases: []
	},
	{
		name: 'verify',
		signature: 'verify',
		description: 'Verify an exact commit in a clean snapshot and gate on its record.',
		term: 'verify',
		aliases: []
	},
	{
		name: 'task',
		signature: 'task',
		description: 'Committed module tasks, assigned workers and evidence-based completion.',
		term: 'task',
		aliases: []
	},
	{
		name: 'tracker',
		signature: 'tracker [args...]',
		description: 'Use the shared Tracker service.',
		term: 'tracker [args...]',
		aliases: []
	},
	{
		name: 'land',
		signature: 'land [pr]',
		description: 'Test what a pull request changes, merge it if nothing got worse, and record it.',
		term: 'land [options] [pr]',
		aliases: []
	},
	{
		name: 'deploy',
		signature: 'deploy [project] [environment]',
		description: 'Prepare and deploy one project release with reviewed Docker scripts.',
		term: 'deploy [options] [project] [environment]',
		aliases: []
	},
	{
		name: 'module',
		signature: 'module',
		description: 'Discover and add project capabilities.',
		term: 'module',
		aliases: []
	},
	{
		name: 'plugin',
		signature: 'plugin',
		description: 'Discover external capability and testing plugins.',
		term: 'plugin',
		aliases: []
	},
	plainHelp('modules', 'Inspect fleet module progress.'),
	{
		name: 'api',
		signature: 'api',
		description: 'Query local or hosted Harness resources and control authorized agents.',
		term: 'api [options]',
		aliases: []
	},
	{
		name: 'permissions',
		signature: 'permissions',
		description: 'Read declared user profiles and access grants.',
		term: 'permissions [options]',
		aliases: []
	},
	{
		name: 'history',
		signature: 'history',
		description: 'Keep verification records, evidence and reasons in Git, and read them back.',
		term: 'history',
		aliases: []
	},
	{
		name: 'hooks',
		signature: 'hooks',
		description:
			'Opt-in local Git hooks: a passing verification before a push, and a short commit message.',
		term: 'hooks',
		aliases: []
	},
	{
		name: 'console',
		signature: 'console',
		description:
			'Embed the Harness console in a SvelteKit application, behind its own admin policy.',
		term: 'console',
		aliases: []
	},
	{
		name: 'audit',
		signature: 'audit [path]',
		description: 'Audit Harness rules and optionally review Clean Code principles with Jev.',
		term: 'audit [options] [path]',
		aliases: []
	},
	plainHelp(
		'design',
		'Author, list and render design canvases of HTML artboards in designs/.',
		'design [options]'
	),
	plainHelp('qa-sync', 'Sync Slack QA threads to issues.', 'qa-sync [options]'),
	plainHelp(
		'credential',
		'Request Vault logins and generated passwords, and check site recipes.',
		'credential [options]'
	),
	plainHelp(
		'vault',
		'Manage the local Vault executor. Manage Vault login requests and devices. Approval happens on the iPhone with Face ID.',
		'vault [options]'
	),
	plainHelp(
		'container-browser',
		'Run a private browser in a local container.',
		'container-browser [options] <action> [value]'
	),
	plainHelp('e2e', 'Run containerized E2E suites with network shaping and budget gates.', 'e2e'),
	plainHelp(
		'mythos',
		'Run Claude Code Mythos inside an isolated Canada VPN container.',
		'mythos [options]'
	),
	plainHelp('x-digest', 'Send a read-only X digest.', 'x-digest [options] [action]'),
	plainHelp(
		'response-check',
		'Check whether an LLM answer follows a user request using JEV.',
		'response-check [options]'
	)
];
function plainHelp(name: string, description: string, term = name) {
	return { name, signature: name, description, term, aliases: [] };
}
