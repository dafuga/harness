import { delimiter, join } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { runHarness } from '../../support/cli';
import { withTempRepo } from '../../support/temporary';

const haikuRoute = (item: string) => ({
	status: 'design-routed',
	designRoute: { item, model: 'claude-haiku-5-5', effort: 'medium', cli: 'claude' }
});

async function runDesignRoute(
	root: string,
	git: (...args: string[]) => string,
	item: Record<string, unknown>,
	designItems: Record<string, unknown>[]
) {
	const bin = join(root, 'bin');
	await mkdir(bin);
	await writeFile(join(bin, 'config.json'), JSON.stringify({ item, designItems }));
	await writeFile(
		join(bin, 'tracker'),
		`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const store = path.join(__dirname, 'tracker.json');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const state = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store)) : { notes_log: [], calls: [] };
const args = process.argv.slice(2);
state.calls.push(args);
fs.writeFileSync(store, JSON.stringify(state));
const [action, , note] = args;
if (action === 'show') console.log(JSON.stringify({ ...config.item, notes_log: state.notes_log }));
else if (action === 'list') {
	const kindIdx = args.indexOf('--kind');
	const parentIdx = args.indexOf('--parent');
	if (kindIdx !== -1 && args[kindIdx + 1] === 'design') console.log(JSON.stringify(config.designItems));
	else if (parentIdx !== -1) console.log(JSON.stringify(config.designItems.filter((r) => r.parent === args[parentIdx + 1])));
	else console.log('[]');
} else if (action === 'add')
	console.log(JSON.stringify({ id: 'newdesign1', parent: config.item.id, project: 'harness', title: args[1] }));
else if (action === 'launch') console.log(JSON.stringify({ id: args[1], auto: 'launched' }));
else if (action === 'unlaunch') process.exit(0);
else if (action === 'pick')
	console.log(JSON.stringify({ item_id: args[1], task_type: 'design', model: 'fable', effort: 'high', cli: 'claude' }));
else if (action === 'note') {
	state.notes_log.push({ text: note });
	fs.writeFileSync(store, JSON.stringify(state));
} else process.exit(2);
`,
		{ mode: 0o755 }
	);
	await writeFile(join(root, 'README.md'), 'project');
	git('add', 'README.md');
	git('commit', '-qm', 'fixture');
	const env = { PATH: bin + delimiter + process.env.PATH, HARNESS_ANALYTICS_DISABLED: '1' };
	const out = await runHarness(
		['build', 'page', 'PhoneConnectionDialog', '--design', '--from', String(item.id)],
		root,
		true,
		env
	);
	const state = JSON.parse(await readFile(join(bin, 'tracker.json'), 'utf8'));
	return { receipt: JSON.parse(out.stdout), calls: state.calls as string[][] };
}

test(
	'reuses an already-running drawing item without creating a duplicate or relaunching',
	() =>
		withTempRepo(async ({ root, git }) => {
			const running = {
				id: 'bz5vx2zjq7',
				parent: '7vfefn3e0r',
				project: 'harness',
				title: 'Designs for page PhoneConnectionDialog [build 7vfefn3e0r]',
				status: 'in_progress',
				auto: 'harbor-mbp-2@2026-12-06#1'
			};
			const { receipt, calls } = await runDesignRoute(root, git, running, [running]);
			expect(receipt).toMatchObject(haikuRoute('bz5vx2zjq7'));
			expect(calls.some((c) => c[0] === 'add')).toBe(false);
			expect(calls.some((c) => c[0] === 'launch')).toBe(false);
			expect(calls.some((c) => c[0] === 'unlaunch' || c[0] === 'pick')).toBe(false);
		}),
	60_000
);

test(
	'reuses an open unlaunched drawing item from another build and launches it with Haiku',
	() =>
		withTempRepo(async ({ root, git }) => {
			const openUnlaunched = {
				id: 'bz5vx2zjq7',
				parent: '7vfefn3e0r',
				project: 'harness',
				title: 'Designs for page PhoneConnectionDialog [build 7vfefn3e0r]',
				status: 'open',
				auto: null
			};
			const item = { id: 'otherbuild', title: 'Build page: PhoneConnectionDialog', project: 'harness' };
			const { receipt, calls } = await runDesignRoute(root, git, item, [openUnlaunched]);
			expect(receipt).toMatchObject(haikuRoute('bz5vx2zjq7'));
			expect(calls.some((c) => c[0] === 'add')).toBe(false);
			expect(calls).toContainEqual(['launch', 'bz5vx2zjq7', '--model', 'claude-haiku-5-5:medium']);
			expect(calls.some((c) => c[0] === 'unlaunch' || c[0] === 'pick')).toBe(false);
		}),
	60_000
);

test(
	'creates and launches a fresh Haiku drawing item when only closed or unrelated design items exist',
	() =>
		withTempRepo(async ({ root, git }) => {
			const unrelated = [
				{
					id: 'closedold1',
					parent: 'oldbuild01',
					project: 'harness',
					title: 'Designs for page PhoneConnectionDialog [build oldbuild01]',
					status: 'done',
					auto: null
				},
				{
					id: 'reviewitem',
					parent: 'batch15',
					project: 'harness',
					title: 'Design review: PhoneConnectionDialog (batch 15)',
					status: 'open',
					auto: null
				},
				{
					id: 'otherpage1',
					parent: 'otherbuild',
					project: 'harness',
					title: 'Designs for page PhoneConnectionDialogSettings [build otherbuild]',
					status: 'in_progress',
					auto: 'running'
				}
			];
			const item = { id: 'buildfresh', title: 'Build page: PhoneConnectionDialog', project: 'harness' };
			const { receipt, calls } = await runDesignRoute(root, git, item, unrelated);
			expect(receipt).toMatchObject(haikuRoute('newdesign1'));
			const addCall = calls.find((c) => c[0] === 'add');
			expect(addCall).toContain('--model');
			expect(addCall).toContain('claude-haiku-5-5:medium');
			expect(addCall).not.toContain('--later');
			expect(calls).toContainEqual(['launch', 'newdesign1', '--model', 'claude-haiku-5-5:medium']);
			expect(calls.some((c) => c[0] === 'unlaunch' || c[0] === 'pick')).toBe(false);
		}),
	60_000
);
