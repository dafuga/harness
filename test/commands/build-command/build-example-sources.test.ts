import { describe, expect, test } from 'vitest';
import {
	examplesByPath,
	examplesSource
} from '../../../src/commands/development-tooling/build-command/change-check/exampleSources';
import {
	exampleBreaks,
	hasPageExample
} from '../../../src/commands/development-tooling/build-command/change-check/exampleCompat';
import { pageProps } from '../../../src/commands/development-tooling/build-command/buildExtendBrief';

const part = 'src/shared/Sidebar.svelte';
const script = (module: string) =>
	`<script module lang="ts">\n${module}\n</script>\n<script lang="ts">\n\tlet { brand } = $props();\n</script>\n`;

/** A revision as a map of files; a folder reads as an error, as the build branch's reader gives it. */
const revision =
	(files: Record<string, string>, folders: string[] = []) =>
	async (path: string) => {
		if (folders.includes(path)) throw new Error(`EISDIR: ${path}`);
		return files[path];
	};

describe('reading the examples of a part that keeps them in companion files', () => {
	test('a part with its examples inline reads as it is written', async () => {
		const text = script("\texport const examples = { Plans: { brand: 'Plans' }, };");
		expect(await examplesSource(part, revision({ [part]: text }))).toBe(text);
		expect(await examplesSource('src/missing.svelte', revision({}))).toBeUndefined();
	});

	test('re-exported examples are followed into page files, groups spread in and named values', async () => {
		const read = revision(
			{
				[part]: script("\texport { examples } from './Sidebar.examples';"),
				'src/shared/Sidebar.examples.ts': [
					"import { Plans } from './Sidebar.examples/Plans';",
					"import { vault as group } from './Sidebar.examples/vault';",
					"import { Agents as agents } from './Sidebar.examples/Agents';",
					"const local = { brand: 'Local' };",
					'export const examples = { Plans, ...group, Agents: agents, Local: local, Snip: snippet };'
				].join('\n'),
				'src/shared/Sidebar.examples/Plans.ts': "export const Plans = { brand: 'Plans' };",
				'src/shared/Sidebar.examples/Agents.ts': "export const Agents = { brand: 'Agents' };",
				'src/shared/Sidebar.examples/vault.ts':
					"export const vault = { Vault: { brand: 'Vault' } };"
			},
			['src/shared/Sidebar.examples']
		);
		const text = (await examplesSource(part, read))!;
		const followed = text.slice(0, text.indexOf('<script'));
		expect(followed.replace(/\s+/g, '')).toBe(
			"exportconstexamples={Plans:{brand:'Plans'},Vault:{brand:'Vault'},Agents:{brand:'Agents'},Local:{brand:'Local'},Snip:snippet};"
		);
		expect(text.endsWith(script("\texport { examples } from './Sidebar.examples';"))).toBe(true);
		for (const page of ['Plans', 'Vault', 'Agents', 'Local'])
			expect(hasPageExample(text, page)).toBe(true);
		expect(pageProps('Vault', text)).toContain('examples.Vault');
		expect(pageProps('Members', text)).toBe('');
	});

	test('an import cycle or a missing module leaves the names as written', async () => {
		const read = revision({
			[part]: script("\texport { examples } from './Sidebar.examples';"),
			'src/shared/Sidebar.examples.ts':
				"import { examples as again } from './Sidebar.examples';\nimport { Gone } from './Gone';\nexport const examples = { ...again, Gone };"
		});
		const text = (await examplesSource(part, read))!;
		expect(text).toContain('Gone');
		expect(hasPageExample(text, 'Gone')).toBe(true);
	});
});

describe('companion examples against the checks of earlier pages', () => {
	test('moving the examples out unchanged, as the size rule tells a worker, breaks no earlier page', async () => {
		const inline = script(
			[
				"\texport const example = { brand: 'Default' };",
				"\texport const examples = {\n\t\tPlans: { brand: 'Plans' },\n\t\tget Vault() {\n\t\t\treturn { brand: 'Vault' };\n\t\t}\n\t};"
			].join('\n')
		);
		const moved = revision({
			[part]: script("\texport { example, examples } from './Sidebar.examples';"),
			'src/shared/Sidebar.examples.ts': [
				"import { Plans } from './Sidebar.examples/Plans';",
				"import { vault } from './Sidebar.examples/vault';",
				"export const example = { brand: 'Default' };",
				'export const examples = { Plans, ...vault, Members };',
				"import { Members } from './Sidebar.examples/Members';"
			].join('\n'),
			'src/shared/Sidebar.examples/Plans.ts': "export const Plans = {\n\tbrand: 'Plans'\n};",
			'src/shared/Sidebar.examples/vault.ts':
				"export const vault = { get Vault() { return { brand: 'Vault' }; } };",
			'src/shared/Sidebar.examples/Members.ts': "export const Members = { brand: 'Members' };"
		});
		const before = (await examplesSource(part, revision({ [part]: inline })))!;
		const after = (await examplesSource(part, moved))!;
		expect(exampleBreaks(before, after)).toEqual([]);
		expect(hasPageExample(after, 'Members')).toBe(true);
		const edited = after
			.replace("brand: 'Plans'", "brand: 'Plans 2'")
			.replace("'Default'", "'Other'");
		expect(exampleBreaks(before, edited)).toEqual(['example', 'examples.Plans']);
	});

	test('a brief is given each child by its path, as its examples read', async () => {
		const read = revision({
			[part]: script("\texport const examples = { Plans: { brand: 'P' } };")
		});
		const landed = await examplesByPath([part, 'src/shared/Gone.svelte'], read);
		expect(Object.keys(landed)).toEqual([part, 'src/shared/Gone.svelte']);
		expect(landed['src/shared/Gone.svelte']).toBeUndefined();
		expect(hasPageExample(landed[part]!, 'Plans')).toBe(true);
	});
});
