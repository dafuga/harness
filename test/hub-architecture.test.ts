import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	checkHubArchitecture,
	hubArchitectureReport
} from '../src/audit/development-tooling/hubArchitectureCheck';
import {
	COMMAND_ENTRIES,
	KEPT_ROOTS
} from '../src/audit/development-tooling/hubArchitectureCommands';
import {
	auditHubArchitecture,
	readHubSources
} from '../src/audit/development-tooling/hubArchitectureSources';
import {
	PUBLIC_ACCESS_FILES,
	publicAccessFindings
} from '../src/audit/development-tooling/hubArchitecturePublic';
import type { HubSources } from '../src/audit/development-tooling/hubArchitecture.types';

const factory = 'packages/hub/src/lib/factories/TasksFactory.ts';
const route = 'packages/hub/src/routes/api/tasks/+server.ts';
const page = 'packages/hub/src/routes/tasks/+page.svelte';
const card = 'packages/hub/src/components/TaskCard.svelte';

function sources(extra: Record<string, string> = {}): HubSources {
	return {
		factoryNames: ['TasksFactory'],
		packages: new Map(),
		files: new Map(
			Object.entries({
				[factory]: 'export const list = () => [];',
				[route]:
					"import { list } from '$lib/factories/TasksFactory';\nexport const GET = () => list();",
				[page]:
					"<script>import TaskCard from '../../components/TaskCard.svelte';</script><TaskCard />",
				[card]: '<script>let { title } = $props();</script>{title}',
				...extra
			})
		)
	};
}

const uses = (specifier: string) =>
	`<script>import * as used from '${specifier}';</script><TaskCard />`;

test('a thin route and props-only component pass', () => {
	expect(hubArchitectureReport(sources())).toMatchObject({ logic: [], ui: [] });
});

test('planted behaviour, component network calls and thick routes fail', () => {
	const planted = 'packages/hub/src/utils/planted.ts';
	const planted_sources = sources({
		[planted]: 'export const planted = () => 1;',
		[page]: uses('../../utils/planted') + uses('../../components/TaskCard.svelte'),
		[card]: "<script>import { list } from '$lib/factories/TasksFactory'; fetch('/x');</script>",
		[route]: 'export const GET = (event) => { if (event) return 1; return 2; };'
	});
	const result = checkHubArchitecture(planted_sources, { logic: [], ui: [] });
	expect(result.logic).toEqual([route, planted]);
	expect(result.ui).toEqual([card]);
	expect(result.findings).toHaveLength(3);
});

test('helpers, route markup and thick bridges cannot hide a violation', () => {
	const helper = 'packages/hub/src/components/TaskCard.load.ts';
	const effect = 'packages/hub/src/utils/effect.ts';
	const bridge = 'packages/hub/src/adapters/NativeAdapter.ts';
	const report = hubArchitectureReport(
		sources({
			[card]: "<script>import { load } from './TaskCard.load';</script>{load}",
			[helper]: "import { effect } from '../utils/effect';\nexport const load = effect;",
			[effect]: "export const effect = () => fetch('/x');",
			[bridge]: 'export function open(id) { if (id) return 1; return 2; }',
			[page]:
				"<script>import TaskCard from '../../components/TaskCard.svelte';" +
				"import { open } from '../../adapters/NativeAdapter';</script><div><TaskCard /></div>"
		})
	);
	expect(report.ui).toEqual([helper, card, page]);
	expect(report.logic).toEqual([bridge, effect]);
});

test('code the app never imports, and type imports, are not counted', () => {
	const unused = 'packages/reports/src/utils/unused.ts';
	const typed = 'packages/hub/src/utils/typed.ts';
	const report = hubArchitectureReport(
		sources({
			[unused]: 'export const unused = () => 1;',
			[typed]: 'export const value = 1;',
			[page]: '<script lang="ts">import type { value } from \'../../utils/typed\';</script>'
		})
	);
	expect(report.logic).toEqual([]);
});

test('the allow-list only shrinks and drops fixed entries', () => {
	const planted = 'packages/hub/src/utils/planted.ts';
	const listed = { logic: [planted, 'packages/hub/src/utils/gone.ts'], ui: [] };
	const app = sources({
		[planted]: 'export const planted = () => 1;',
		[route]: "import { planted } from '../../../utils/planted';\nexport const GET = planted;"
	});
	const stale = checkHubArchitecture(app, listed).findings;
	expect(stale.map((finding) => finding.path)).toEqual(['packages/hub/src/utils/gone.ts']);
	const grown = checkHubArchitecture(app, { logic: [planted], ui: [] }, { logic: [], ui: [] });
	expect(grown.findings[0]?.message).toContain('may only shrink');
});

test('command code outside factories fails, new or grown', () => {
	const land = 'src/commands/projects-sessions/LandCommand.ts';
	const loose = 'src/workflows/landPullRequest.ts';
	const spawned = 'scripts/sweep.ts';
	const step = 'src/factories/TasksFactory/step.ts';
	const app = sources({
		[land]:
			"import { land } from '../../workflows/landPullRequest';\n" +
			"import { step } from '../../factories/TasksFactory/step';\nexport const run = () => land(step);",
		[loose]: "export const land = () => spawn('scripts/sweep.ts');",
		[spawned]: 'export const sweep = () => 1;',
		[step]: 'export const step = () => 1;'
	});
	const report = hubArchitectureReport(app);
	expect(report.commands).toEqual({ [spawned]: 1, [loose]: 1 });
	const listed = { logic: [], ui: [], commands: report.commands };
	expect(checkHubArchitecture(app, listed).findings).toEqual([]);
	const added = 'src/workflows/added.ts';
	app.files.set(added, 'export const added = () => 1;');
	app.files.set(loose, "import { added } from './added';\nexport const land = () => added;");
	app.files.delete(spawned);
	const findings = checkHubArchitecture(app, listed).findings;
	expect(findings.map((next) => [next.path, next.message])).toEqual([
		[added, 'New COMMAND code outside factories.'],
		[loose, 'Command code outside factories grew; write it as a factory step.'],
		[spawned, 'Remove from the COMMAND allow-list: fixed or gone.']
	]);
	const raised = { ...listed, commands: { ...listed.commands, [loose]: 9 } };
	expect(checkHubArchitecture(app, raised, listed).findings.map((next) => next.message)).toContain(
		'The COMMAND allow-list may only shrink.'
	);
});

test('a listed command file that the check stops reaching cannot leave the list silently', () => {
	const land = 'src/commands/projects-sessions/LandCommand.ts';
	const queue = 'src/services/landingQueue.ts';
	const code = 'export const queue = () => 1;';
	const app = sources({
		[land]:
			"import { queue } from '../../services/landingQueue';\nexport const run = () => queue();",
		[queue]: code
	});
	const before = { logic: [], ui: [], commands: { [queue]: 1 } };
	const dropped = { logic: [], ui: [], commands: {} };
	expect(checkHubArchitecture(app, before, undefined, before).findings).toEqual([]);
	app.files.set(land, 'export const run = () => 1;');
	const lost = [
		{ path: queue, rule: 'hub-architecture', message: expect.stringContaining('no longer reaches') }
	];
	expect(checkHubArchitecture(app, before).findings).toEqual(lost);
	expect(checkHubArchitecture(app, dropped, undefined, before).findings).toEqual(lost);
	app.files.delete(queue);
	expect(checkHubArchitecture(app, dropped, undefined, before).findings).toEqual([]);
});

test('tracker code the old land command loaded stays checked', () => {
	const caller = 'src/services/trackerPart.ts';
	for (const root of KEPT_ROOTS) {
		const app = sources({
			[root]:
				"import { part } from '../../../services/trackerPart';\nexport const call = () => part();",
			[caller]: 'export const part = () => 1;'
		});
		expect(Object.keys(hubArchitectureReport(app).commands)).toEqual([root, caller]);
	}
});

test('this repository has no Hub violations beyond its allow-list', () => {
	const root = fileURLToPath(new URL('..', import.meta.url));
	expect(
		[...COMMAND_ENTRIES, ...KEPT_ROOTS].filter((path) => !existsSync(join(root, path)))
	).toEqual([]);
	expect(auditHubArchitecture(root)).toEqual([]);
}, 30_000);

test('root src files a Worker loads are counted once', () => {
	const entry = 'packages/relay/src/index.ts';
	const shared = 'src/utils/shared.ts';
	const report = hubArchitectureReport(
		sources({
			[entry]:
				"import { shared } from '../../../src/utils/shared';\nexport default { fetch: shared };",
			[shared]: 'export const shared = () => 1;'
		})
	);
	expect(
		[...report.logic, ...Object.keys(report.commands)].filter((p) => p === shared)
	).toHaveLength(1);
});

test('a Worker is counted, and its files join the list only the first time', () => {
	const entry = 'packages/relay/src/index.ts';
	const planted = 'packages/relay/src/rooms.ts';
	const app = 'packages/hub/src/utils/planted.ts';
	const worker = sources({
		[entry]: "import { join } from './rooms';\nexport default { fetch: join };",
		[planted]: 'export const join = () => 1;',
		[app]: 'export const planted = () => 1;',
		[page]: uses('../../utils/planted')
	});
	expect(hubArchitectureReport(worker).logic).toEqual([app, entry, planted]);
	const listed = { logic: [app, entry, planted], ui: [], workers: true };
	const rules = (base: { logic: string[]; ui: string[]; workers?: boolean }) =>
		checkHubArchitecture(worker, listed, base).findings.map((finding) => finding.path);
	expect(rules({ logic: [], ui: [] })).toEqual([app]);
	expect(rules({ logic: [app], ui: [], workers: true })).toEqual([entry, planted]);
	const unmarked = { logic: [app, entry, planted], ui: [] };
	const after = checkHubArchitecture(worker, unmarked, { ...listed }).findings;
	expect(after.map((finding) => finding.path)).toEqual(['harness.hub-architecture.json']);
});

test('only a listed file may open check-access to everyone', () => {
	const module = 'packages/factory-runtime/src/workflows/factory-line/modules/checkAccess.ts';
	const listed = PUBLIC_ACCESS_FILES[0]!;
	const other = 'packages/hub/src/lib/factories/OtherServerFactory.ts';
	const from = "'../../../../factory-runtime/src/workflows/factory-line/modules/checkAccess';\n";
	const found = (path: string, body: string, imports = 'import { checkAccess } from ') =>
		publicAccessFindings(
			sources({ [module]: 'export const checkAccess = 1;', [path]: imports + from + body })
		).map((finding) => finding.path);
	const open = "checkAccess({ who: 'public', why: 'x' });";
	expect(found(listed, open)).toEqual([]);
	expect(found(other, "checkAccess({ who: 'owner', allow: [] });")).toEqual([]);
	for (const body of [
		open,
		"checkAccess({ who: 'pub' + 'lic', why: 'x' });",
		'checkAccess(settings);',
		"checkAccess({ who: 'owner', ...settings });",
		'export const guard = checkAccess;'
	])
		expect(found(other, body)).toEqual([other]);
	expect(found(other, 'guard(settings);', 'import { checkAccess as guard } from ')).toEqual([
		other
	]);
	expect(found(other, '', 'import * as access from ')).toEqual([other]);
});

test('a copy of the one public factory under another name is refused as loaded', () => {
	const loaded = readHubSources(fileURLToPath(new URL('..', import.meta.url)));
	const listed = PUBLIC_ACCESS_FILES[0]!;
	const copy = listed.replace('Downloads', 'Copied');
	expect(publicAccessFindings(loaded)).toEqual([]);
	loaded.files.set(copy, loaded.files.get(listed)!);
	expect(publicAccessFindings(loaded).map((finding) => finding.path)).toEqual([copy]);
	const module = "'@dafuga01/factory-runtime/modules/checkAccess';\n";
	loaded.files.set(copy, 'export * from ' + module);
	expect(publicAccessFindings(loaded).map((finding) => finding.path)).toEqual([copy]);
}, 60000);

test('the module folder allows designed modules and its own helpers only', () => {
	const folder = 'packages/factory-runtime/src/workflows/factory-line/modules/';
	const entry = 'packages/hub/src/lib/factories/TasksFactory.ts';
	const runtime = { folder: 'packages/factory-runtime', exports: {} as Record<string, string> };
	runtime.exports['./modules/*'] = './src/workflows/factory-line/modules/*.ts';
	const names = ['listed', 'helper', 'unlisted', 'shared'];
	const code = (name: string) => `export const ${name} = () => 1;`;
	const found = hubArchitectureReport({
		...sources({
			[entry]: names
				.filter((name) => name !== 'helper')
				.map((name) => `import '@dafuga01/factory-runtime/modules/${name}';`)
				.join('\n'),
			[route]: `import '$lib/factories/TasksFactory';\nexport const GET = () => 1;`,
			[folder + 'factoryModules.ts']: `export const list = [{ file: '${folder}listed.ts' }];`,
			[folder + 'listed.ts']: `import './helper';\nimport './shared';\n${code('listed')}`,
			[folder + 'helper.ts']: code('helper'),
			// Imported from outside the folder as well, so not the folder's helper.
			[folder + 'shared.ts']: code('shared'),
			[folder + 'unlisted.ts']: code('unlisted')
		}),
		packages: new Map([['@dafuga01/factory-runtime', runtime]])
	});
	expect(found.logic).toEqual([folder + 'shared.ts', folder + 'unlisted.ts']);
});
