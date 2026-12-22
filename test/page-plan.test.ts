import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	checkPagePlan,
	isPrototypePage,
	moduleFile,
	plannedParts,
	savePagePlan
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/pagePlan';

const ui = 'packages/reports/src/components/hub-home/';
const list = 'output/build-plans/prototypes/harness-hub/prototype.json';
const planned = 'output/build-plans/prototypes/harness-hub/pages/DemoPage.json';
const prototype = {
	version: '1-a',
	components: [
		{ name: 'ListRow', usedBy: ['DemoPage'] },
		{ name: 'ListGroup', usedBy: ['DemoPage'] },
		{ name: 'AppShell', usedBy: [], onEveryPage: true }
	],
	factories: [
		{
			name: 'DemoFactory',
			line: [
				{ own: true, name: 'prepare-demo' },
				{ own: false, module: 'check-access' }
			]
		}
	],
	modules: [{ name: 'check-access' }],
	renamed: [['OldRow', 'ListRow', 'New name']]
};
const page = (...parts: string[]) =>
	`<script>\n${parts.map((part) => `\timport ${part} from './${part}.svelte';`).join('\n')}\n</script>\n`;
let root = '';
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });

function commit(files: Record<string, string>) {
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, file)), { recursive: true });
		writeFileSync(join(root, file), text);
	}
	git('add', '-A');
	git('commit', '-qm', 'change', '--allow-empty');
}
const refusal = () => {
	try {
		checkPagePlan(root, 'DemoPage');
	} catch (error) {
		return (error as Error).message;
	}
	return 'accepted';
};

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'page-plan-')));
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.test');
	commit({
		[list]: JSON.stringify(prototype),
		'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json': JSON.stringify({
			pages: { demo: { name: 'Demo', own: { a: ['DemoFactory'] } } }
		}),
		'packages/reports/src/lib/projects-sessions/hub-home/DemoFactory.ts': 'export {};\n',
		'packages/factory-runtime/src/workflows/factory-line/modules/checkAccess.ts': 'export {};\n',
		[ui + 'DemoPage.svelte']: page('ListRow'),
		[ui + 'ListRow.svelte']: "<script>\n\timport './row.css';\n</script>\n",
		[ui + 'row.css']: '.row { gap: 4px; }\n',
		[ui + 'ListGroup.svelte']: '<p>group</p>\n'
	});
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('the latest parts are planned with exact versions and accepted', () => {
	expect(isPrototypePage(root, 'DemoPage')).toBe(true);
	expect(isPrototypePage(root, 'OtherPage')).toBe(false);
	expect(refusal()).toContain('It has no plan yet.');
	const { parts } = savePagePlan(root, 'DemoPage');
	expect(parts.map(({ kind, name, action }) => [kind, name, action])).toEqual([
		['page', 'DemoPage', 'refine'],
		['component', 'ListRow', 'reuse'],
		['component', 'ListGroup', 'reuse'],
		['factory', 'DemoFactory', 'reuse'],
		['module', 'check-access', 'reuse']
	]);
	expect(plannedParts(root, 'DemoPage')).toEqual(['DemoPage', 'ListRow', 'ListGroup']);
	expect(parts.every(({ version }) => /^[a-f0-9]{64}$/.test(version ?? ''))).toBe(true);
	expect(JSON.parse(readFileSync(join(root, planned), 'utf8')).prototype).toBe('1-a');
	expect(refusal()).toBe('accepted');
});

test('a part that changed is refused by name and only that part is planned again', () => {
	savePagePlan(root, 'DemoPage');
	commit({ [ui + 'row.css']: '.row { gap: 8px; }\n' });
	expect(refusal()).toBe(
		'DemoPage cannot be built:\nThe component ListRow changed since the plan.\n' +
			'Run harness plan page DemoPage: it plans only these parts again.'
	);
	expect(savePagePlan(root, 'DemoPage').plannedAgain).toEqual(['component ListRow']);
	commit({});
	expect(refusal()).toBe('accepted');
	commit({ [list]: JSON.stringify({ ...prototype, version: '2-b' }) });
	expect(refusal()).toContain('The prototype is now 2-b, the plan was made from 1-a.');
});

test('a part that does a job twice is refused with the one to use', () => {
	savePagePlan(root, 'DemoPage');
	const plan = () => () => savePagePlan(root, 'DemoPage');
	commit({
		[ui + 'DemoPage.svelte']: page('OldRow'),
		[ui + 'OldRow.svelte']: '<p>old</p>\n'
	});
	expect(refusal()).toContain('OldRow is an old name: ListRow does that job.');
	expect(plan()).toThrow('OldRow is an old name: ListRow does that job.');
	commit({
		[ui + 'DemoPage.svelte']: page('ListRow'),
		'packages/hub/src/built/ListRow.svelte': '<p>second</p>\n'
	});
	expect(plan()).toThrow('ListRow exists 2 times');
});

test('a part to build is refused while it is missing and once somebody else built it', () => {
	const components = [...prototype.components, { name: 'Meter', usedBy: ['DemoPage'] }];
	commit({ [list]: JSON.stringify({ ...prototype, components }) });
	savePagePlan(root, 'DemoPage');
	commit({});
	expect(refusal()).toContain('The component Meter is not built yet.');
	commit({ [ui + 'Meter.svelte']: '<p>meter</p>\n' });
	expect(refusal()).toContain(`The component Meter exists already: ${ui}Meter.svelte.`);
});

test('a module is found when only the order of its words differs', () => {
	expect(moduleFile('hub-read')).toBe(moduleFile('read-hub'));
	expect(moduleFile('read-hub')).toMatch(/readHub\.ts$/);
	expect(moduleFile('hub-write')).toBeUndefined();
});
