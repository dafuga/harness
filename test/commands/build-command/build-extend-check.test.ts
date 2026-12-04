import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { changeCheck } from '../../../src/commands/development-tooling/build-command/change-check/changeCheckEntry';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';

const header = 'packages/hub/src/components/shared-primitives/PageHeader.svelte';
const tests = 'packages/hub/test/components/shared-primitives/';
const own = `${tests}page-header.test.ts`;
const added = `${tests}page-header.vault-add-login-dialog.test.ts`;

/** The shared header as two earlier pages left it: the first page's default, and one page entry. */
const scheduled = "{ title: 'Scheduled tasks', subtitle: '6 upcoming · 5 routines' }";
const agents = "HubAgentsPage: { title: 'Agents', variant: 'title' }";
const requests =
	"get VaultRequestsPage() {\n\t\t\treturn { title: 'Requests', variant: 'toolbar' };\n\t\t}";
const addLogin = "VaultAddLoginDialog: { title: 'Add login', variant: 'dialog' }";
const source = (pages: string[], example = scheduled, variants = "'panel' | 'title' | 'toolbar'") =>
	[
		'<script module lang="ts">',
		`\texport const example = ${example};`,
		...(pages.length ? [`\texport const examples = {\n\t\t${pages.join(',\n\t\t')}\n\t};`] : []),
		'</script>',
		'',
		'<script lang="ts">',
		`\tlet { title, subtitle, variant = 'panel' }: { title: string; subtitle?: string; variant?: ${variants} } = $props();`,
		'</script>',
		'',
		'<h2 data-variant={variant}>{title}</h2>',
		''
	].join('\n');
const wider = "'panel' | 'title' | 'toolbar' | 'dialog'";

let repo: string;
let base: string;
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const write = (path: string, content: string) => {
	mkdirSync(dirname(join(repo, path)), { recursive: true });
	writeFileSync(join(repo, path), content);
};
const commit = (pages: string[]) => {
	write(header, source(pages));
	write(own, `// ${own}\n`);
	git('add', '.');
	git('commit', '-q', '-m', 'chore: the header as earlier pages built it');
	base = git('rev-parse', 'HEAD');
};

beforeEach(async () => {
	repo = await createTempDirectory('harness-extend-check-');
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.invalid');
	commit([agents, requests]);
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

/** The check of an edit that extends the shared header for `page`; every test command passes. */
async function check(page: string[] = ['--page', 'VaultAddLoginDialog']) {
	const commands: string[] = [];
	const report = join(repo, 'out/PageHeader.change.json');
	const flags = ['--base', base, '--target', header, '--added', added, '--existing', own];
	const code = await changeCheck(
		[...flags, '--report', report, '--shared', ...page],
		repo,
		(run) => {
			commands.push(run.join(' '));
			return true;
		}
	);
	const verdict = JSON.parse(readFileSync(report, 'utf8')) as ChangeVerdict;
	return { code, commands, verdict };
}

describe('the check of an edit that extends a shared layout part for one more page', () => {
	test("passes an edit that adds this page's example and a variant, and keeps the rest", async () => {
		write(header, source([agents, requests, addLogin], scheduled, wider));
		write(added, '// new assertions\n');
		const { code, verdict } = await check();
		expect(code).toBe(0);
		expect(verdict.ran.map((ran) => `${ran.group} ${ran.file} ${ran.result}`)).toEqual([
			`existing ${own} pass`,
			`added ${added} pass`
		]);
	});

	test('passes the first page entry of a part that had only its default example', async () => {
		commit([]);
		write(header, source([addLogin], scheduled, wider));
		expect((await check()).code).toBe(0);
	});

	test('refuses a changed default example before any test: earlier pages are judged with it', async () => {
		write(header, source([agents, requests, addLogin], "{ title: 'Add login' }", wider));
		const { code, commands, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'frozen', ran: [] });
		expect(verdict.detail).toMatch(/read-only.*changed: example$/);
		expect(commands).toEqual([]);
	});

	test("refuses a changed or removed example of an earlier page, by that page's name", async () => {
		const retitled = agents.replace('Agents', 'Add login');
		write(header, source([retitled, addLogin], scheduled, wider));
		const { code, commands, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'frozen', ran: [] });
		expect(verdict.detail).toContain('examples.HubAgentsPage, examples.VaultRequestsPage');
		expect(commands).toEqual([]);
	});

	test('refuses an edit without an example for this page: it would be judged with the default', async () => {
		write(header, source([agents, requests], scheduled, wider));
		const { code, commands, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'rows', ran: [] });
		expect(verdict.detail).toContain(`${header} exports no examples.VaultAddLoginDialog`);
		expect(commands).toEqual([]);
	});

	test('reads formatting as no change, and an edit of a changed design keeps its freedom', async () => {
		const spaced = agents.replace("{ title: 'Agents', ", "{\n\t\t\ttitle: 'Agents',\n\t\t\t");
		write(header, source([spaced, requests, addLogin], scheduled, wider));
		expect((await check()).code).toBe(0);
		// Without a page the edit follows a changed design, whose example may change with it.
		write(header, source([agents], "{ title: 'Add login' }"));
		expect((await check([])).code).toBe(0);
	});
});

const folder = header.replace('.svelte', '');
/** The header re-exports its examples; each page lives in its own file, or in a group spread in. */
const split = (pages: Record<string, string>, groups: Record<string, string> = {}) => {
	write(
		header,
		source([]).replace(
			'</script>',
			`\texport { examples } from './PageHeader.examples';\n</script>`
		)
	);
	const names = Object.keys(pages);
	const imports = names.map((name) => `import { ${name} } from './PageHeader.examples/${name}';`);
	const spreads = Object.keys(groups).map(
		(name) => `import { ${name} } from './PageHeader.examples/${name}';`
	);
	const entries = [...names, ...Object.keys(groups).map((name) => `...${name}`)];
	write(
		`${folder}.examples.ts`,
		[...imports, ...spreads, `export const examples = { ${entries.join(', ')} };`, ''].join('\n')
	);
	for (const [name, body] of Object.entries({ ...pages, ...groups }))
		write(`${folder}.examples/${name}.ts`, `export const ${name} = ${body};\n`);
};
describe('the same check when the shared part keeps its page examples in companion files', () => {
	const vault = `{\n\t${requests}\n}`;
	beforeEach(() => {
		split({ HubAgentsPage: "{ title: 'Agents', variant: 'title' }" }, { vault });
		git('add', '.');
		git('commit', '-q', '-m', 'chore: examples in companion files');
		base = git('rev-parse', 'HEAD');
	});

	test("passes a new page's example in a file of its own, the earlier ones kept", async () => {
		split(
			{
				HubAgentsPage: "{\n\ttitle: 'Agents',\n\tvariant: 'title'\n}",
				VaultAddLoginDialog: "{ title: 'Add login', variant: 'dialog' }"
			},
			{ vault }
		);
		expect((await check()).code).toBe(0);
	});

	test("refuses a change to an earlier page's file, or to a group spread in, by the page's name", async () => {
		split(
			{ HubAgentsPage: "{ title: 'Add login', variant: 'title' }", VaultAddLoginDialog: '{}' },
			{ vault: vault.replace('Requests', 'Logins') }
		);
		const { code, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'frozen', ran: [] });
		expect(verdict.detail).toContain('examples.HubAgentsPage, examples.VaultRequestsPage');
	});

	test('refuses an edit whose companion files give this page no example', async () => {
		const { code, verdict } = await check();
		expect(code).toBe(1);
		expect(verdict).toMatchObject({ cause: 'rows' });
		expect(verdict.detail).toContain('exports no examples.VaultAddLoginDialog');
	});
});
