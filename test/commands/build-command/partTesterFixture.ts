import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createTempDirectory } from '../../support/temporary';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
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
		main: [run.main[0]],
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
export async function partTesterWorkspace() {
	const repo = process.cwd();
	const root = await createTempDirectory('part-tester-');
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

/**
 * What the contract stage stamps on the rows it fixed: which artboard it read, at what size, and
 * how many elements. Rows a fixture writes by hand carry it: without it the tester passes none.
 */
export const readProof = {
	...{ blob: 'f1x'.padEnd(40, '0'), elements: 201 },
	viewport: { width: 1440, height: 900 }
};

/** Fix the real plan's rows in a workspace, as the build does before any worker starts. */
export function fixRealRows(root: string) {
	const { check, elements, run } = realPlanFiles();
	const rows = buildPartRows({ ...run, visual: check.visual, elements: elements as never });
	const fixed = { ...rows, read: readProof };
	writeFileSync(join(root, realPlanFolder, 'part-rows.json'), JSON.stringify(fixed));
}

const dot =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/**
 * Hold a design picture in the plan folder for every part given: a build stops before any worker
 * when one is missing. The picture is a single dot: these fixtures prove no part against it.
 */
export function holdCrops(root: string, parts: { image?: string | null }[]) {
	for (const { image } of parts)
		if (image) writeFileSync(join(root, realPlanFolder, image), Buffer.from(dot, 'base64'));
}

/**
 * Rows the contract stage fixed, without their pictures, and the plan folder without those dots:
 * for a tester that is given no real crop, and so must find none to judge a built part by.
 */
export function dropPictures(root: string) {
	const folder = join(root, realPlanFolder);
	const path = join(folder, 'part-rows.json');
	const fixed = JSON.parse(readFileSync(path, 'utf8')) as { parts: { picture?: string }[] };
	for (const { picture } of fixed.parts)
		if (picture) rmSync(join(folder, picture), { force: true });
	const parts = fixed.parts.map((part) => ({ ...part, picture: undefined }));
	writeFileSync(path, JSON.stringify({ ...fixed, parts }));
}

/** Write a fixture part's props and give the arguments of its check on its plan part's real rows. */
export function fixtureCheckArgv(
	out: string,
	[part, file, kind]: string[],
	stem: string,
	example: object
) {
	const props = join(out, `${stem}.props.json`);
	mkdirSync(out, { recursive: true });
	writeFileSync(props, JSON.stringify(example));
	const target = `packages/hub/src/components/${file}`;
	const rows = `${realPlanFolder}/part-rows.json`;
	return [
		...['--part', part, '--kind', kind, '--target', target, '--rows', rows],
		...['--out', out, '--stem', stem, '--props', props]
	];
}

const component = (part: string, file: string) => [part, `shared-primitives/${file}`, 'component'];

/** Fixture parts of the Tracking card's settings: plan part, file and kind, and example props. */
export const fixtureParts = {
	settingsList: {
		part: component('Settings list', 'SettingsList.svelte'),
		props: {
			rows: [
				{ label: 'Show on Home', detail: 'Progress in the Lists card on Home', checked: true },
				{ label: 'Reminder', detail: 'In Hub and on iPhone', value: 'Fri 4 Dec, 18:00' }
			]
		}
	},
	valuePair: {
		part: component('Label and value pair', 'LabelAndValuePair.svelte'),
		props: { label: 'Due', detail: 'On Reminders and the calendar', value: 'Sat 5 Dec, 10:00' }
	}
};

/**
 * The rows of five parts as the contract stage fixed them for this plan with the look facts it
 * read from the approved artboard (designs/lists/ListDesktop.html at b4656187).
 */
export const realLookRows = () =>
	({ ...read('look-rows.json'), read: readProof }) as { parts: object[]; page: object[] };
