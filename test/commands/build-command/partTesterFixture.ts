import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';

const fixtures = resolve('test/commands/build-command/part-tester-fixtures');
const read = (name: string) => JSON.parse(readFileSync(join(fixtures, name), 'utf8'));

/** The plan folder of the build that passed 36 of 36 parts and showed no item names. */
export const realPlanFolder = 'output/build-plans/HubListDetailPage/run-fixture';

/** The crop roots and the design tree of that plan run, as its `check.json` and `elements.json`. */
export const realPlanFiles = () => ({
	check: read('check.json') as { visual: { name: string; elementIds: string[] }[] },
	elements: read('elements.json') as { id: string; parent: string; text: string }[],
	run: read('run.json').result as Pick<PublishedPlan, 'name' | 'main' | 'shared' | 'data'>
});

/**
 * The page, the real Item row, and a row that does show its name. Both rows are cropped at the
 * same design element, so the build fixes the same rows for them.
 */
export function itemRowPlan(): PublishedPlan {
	const { run } = realPlanFiles();
	const page = run.main[0].name;
	const real = (name: string) => run.shared.find((part) => part.name === name)!;
	return {
		name: run.name,
		folder: realPlanFolder,
		designRevision: 'fixture',
		approvalItem: 'sbk6zejn71',
		artboards: [],
		main: [{ ...run.main[0], image: null }],
		shared: [
			{ ...real('Item row'), usedBy: [page] },
			{ ...real('Item row'), name: 'Shown item row', usedBy: [page] },
			...['Tick checkbox', 'Drag handle button', 'New badge'].map((name) => ({
				...real(name),
				usedBy: ['Item row']
			}))
		],
		data: run.data
	};
}

function unpack(folder: string) {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		const path = join(folder, entry.name);
		if (entry.isDirectory()) unpack(path);
		else if (entry.name.endsWith('.txt')) renameSync(path, path.slice(0, -4));
	}
}

/**
 * A small copy of this repository as a part task sees it: the Hub package holds only the fixture
 * parts and their own tests, beside the real shared styles, the real `src` and the installed
 * packages. The plan folder holds the real crop roots and design tree.
 */
export function partTesterWorkspace() {
	const repo = process.cwd();
	const root = mkdtempSync(join(tmpdir(), 'part-tester-'));
	const hub = join(root, 'packages/hub');
	cpSync(join(fixtures, 'hub'), hub, { recursive: true });
	unpack(hub);
	mkdirSync(join(hub, 'src/lib'), { recursive: true });
	for (const path of ['src', 'node_modules', 'packages/desktop', 'packages/reports'])
		symlinkSync(join(repo, path), join(root, path), 'dir');
	symlinkSync(join(repo, 'packages/hub/src/lib/styles'), join(hub, 'src/lib/styles'), 'dir');
	const { check, elements } = realPlanFiles();
	const row = check.visual.find((part) => part.name === 'Item row')!;
	const visual = [...check.visual, { ...row, name: 'Shown item row' }];
	const plan = join(root, realPlanFolder);
	mkdirSync(plan, { recursive: true });
	writeFileSync(join(plan, 'check.json'), JSON.stringify({ visual }));
	writeFileSync(join(plan, 'elements.json'), JSON.stringify(elements));
	writeFileSync(join(root, '.gitignore'), '.cache/\n');
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
	git('init', '-q');
	git('config', 'user.name', 'Part tester fixture');
	git('config', 'user.email', 'fixture@example.invalid');
	git('add', '-A');
	git('commit', '-q', '-m', 'chore: fixture workspace');
	return { root, remove: () => rmSync(root, { recursive: true, force: true }) };
}

export const fixtureFile = (path: string) => join(dirname(fixtures), 'part-tester-fixtures', path);
