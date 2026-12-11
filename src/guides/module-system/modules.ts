// @harness-uid u_efbatyiinb
import type { Guide } from '../development-tooling/guide';

export const modulesGuide: Guide = {
	topic: 'modules',
	summary:
		'Install capability modules that contribute code resources, generators and instructions.',
	steps: [
		'Discover built-in and project-local definitions with harness module list.',
		'Read harness module info <id> before installing.',
		'Add a module, install its dependencies and follow its generated README.',
		'Generate a resource declared by the installed module, implement its application adapters and verify it.'
	],
	rules: [
		'Harness organizes work into two module types, both using harness design|plan|build: UI modules (visual pages, components and features via ui <Name>) and factory modules (non-visual lines of code and AI-powered steps running in a context under granted permissions via factory <Name>). See GLOSSARY.md for the shared module vocabulary.',
		'Every Code destination is module-declared internally. The Plugins catalog lists external capabilities and testing plugins; standard Code capabilities do not appear there.',
		'Headless Playwright is available by default. Generate its first test to prepare its dedicated config and dependency, then install dependencies and Chromium. Headless audio is optional and must be added first.',
		'Use harness plugin list, info, add, generate and test. The existing module commands retain internal capabilities and compatibility.',
		'Only Pages, Code, Translations and Platforms are top-level destinations; APIs, Users & Permissions and Plugins are contributed under Code.',
		'User profiles live in specification/permissions/<id>.json. Their explicit grants name endpoint IDs and HTTP methods, page IDs, and data resources/actions/fields/scopes. This catalog documents declarations; application handlers enforce authorization.',
		'Use harness permissions list, harness permissions show <id> and harness api permissions <endpoint-id>; --root selects project source and --commit or --branch pins its revision.',
		'Module definitions are declarative data; discovery never imports project code.',
		'Installed definitions and generated resource records live in harness.modules.json and are read from the selected revision.',
		'Project modules live in specification/modules/<id>/module.json and use the same schema as built-ins.',
		'Generators support {{name}}, {{PascalName}}, {{camelName}}, {{snakeName}}, {{group}} and {{kebabName}} substitutions in file paths and contents.',
		'Keep credentials server-only and project-specific. Installation never sends email or synchronizes application data.',
		'Offline application adapters own authentication, authorization, idempotency and conflict resolution; no default grants access.'
	],
	antiPatterns: [
		'Do not overwrite existing resource code to install a module.',
		'Do not acknowledge queued work before its durable write completes.',
		'Do not treat navigator.onLine as proof that the backend can be reached.'
	],
	exampleCommands: [
		'harness plugin list --json',
		'harness plugin generate playwright test Smoke',
		'harness plugin test playwright',
		'harness plugin add headless-audio',
		'harness plugin generate headless-audio test Playback',
		'harness plugin test headless-audio',
		'harness module info offline',
		'harness module generate permissions profile Member',
		'harness permissions show member --json',
		'harness api permissions app.endpoint.orders --root .',
		'harness module add email',
		'harness module generate email email Welcome',
		'harness module add offline',
		'harness module generate offline collection Notes',
		'harness module generate services service Invoice --group billing',
		'harness module add rust-wasm',
		'harness module generate rust-wasm kernel Metrics',
		'harness module add rust-backend',
		'harness module generate rust-backend kernel Metrics'
	]
};
