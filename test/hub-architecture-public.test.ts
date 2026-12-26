import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { hubArchitectureReport } from '../src/audit/development-tooling/hubArchitectureCheck';
import {
	PUBLIC_ACCESS_FILES,
	publicAccessFindings
} from '../src/audit/development-tooling/hubArchitecturePublic';
import { readHubSources } from '../src/audit/development-tooling/hubArchitectureSources';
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

test('only a listed file may open check-access to everyone', () => {
	const module = 'packages/factory-runtime/src/workflows/factory-line/modules/checkAccess.ts';
	const listed = PUBLIC_ACCESS_FILES[0];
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
	const listed = PUBLIC_ACCESS_FILES[0];
	const copy = listed.replace('Downloads', 'Copied');
	expect(publicAccessFindings(loaded)).toEqual([]);
	const original = loaded.files.get(listed);
	expect(original).toBeDefined();
	loaded.files.set(copy, original ?? '');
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
