import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { verifiedPageDependency } from '../src/commands/development-tooling/factory-command/factoryUiPageDependencies';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import {
	assertUiTargetApis,
	readUiTargetApis
} from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';

const root = 'packages/hub/src/';
const frame = root + 'components/shared-primitives/HubFrame.svelte';
const page = root + 'built/pages/HubRemindersPage.svelte';
const button = root + 'built/components/shared-primitives/NewReminderButton.svelte';
const types = root + 'built/pages/HubRemindersPage.types.ts';
const code = [
	'import type {Snippet} from "svelte"; let {children, section=""}: {children:Snippet;section?:string}=$props();',
	`import type { HubRemindersChip, HubRemindersRow, HubRemindersGroup } from "./HubRemindersPage.types";
let { pageTitle, desktopChips = [], phoneChips = [], summary = "", newReminderLabel, doneLabel, snoozeLabel, work = { heading: "", count: "", rows: [] }, personal = { heading: "", count: "", rows: [] }, helperText = "", onNewReminder }: { pageTitle?: string; desktopChips: HubRemindersChip[]; phoneChips: HubRemindersChip[]; summary: string; newReminderLabel?: string; doneLabel?: string; snoozeLabel?: string; work: HubRemindersGroup; personal: HubRemindersGroup; helperText: string; onNewReminder?: (event: MouseEvent) => void } = $props();
const rows = $derived<HubRemindersRow[]>(work.rows);`,
	'let {label="", onclick}: {label:string;onclick?: (event:MouseEvent)=>void}=$props();'
];
const paths = [frame, page, button];
const pinRev = '24cd8e0ba756557f59be19f19f17660e2a5ff15a';
function prepare(dir: string, change = false) {
	for (const path of [...paths, types]) {
		const file = join(dir, path);
		mkdirSync(dirname(file), { recursive: true });
		const src = execFileSync('git', ['show', pinRev + ':' + path]).toString('utf8');
		writeFileSync(file, change ? src.replace('onDone?:', 'onDone:') : src);
	}
}
function denyPinnedDrift(repo: TemporaryRepo, rows: unknown) {
	const pageFile = join(repo.root, page);
	writeFileSync(pageFile, readFileSync(pageFile, 'utf8') + '\n');
	repo.git('add', 'packages');
	repo.git('commit', '-qm', 'format');
	expect(() => readUiTargetApis(repo.root, repo.git('rev-parse', 'HEAD'), rows)).toThrow();
	prepare(repo.root, true);
	repo.git('add', 'packages');
	repo.git('commit', '-qm', 'change');
	expect(() => readUiTargetApis(repo.root, repo.git('rev-parse', 'HEAD'), rows)).toThrow();
}
test.each([0, 1, 2])(
	'reviewed generated contract %i preserves imports, required layout and handlers',
	(i) =>
		withTempRepo((repo) => {
			prepare(repo.root);
			repo.git('add', 'packages');
			repo.git('commit', '-qm', 'pin');
			const commit = repo.git('rev-parse', 'HEAD');
			const path = paths[i];
			const rows = [
				{
					part: 'x',
					path,
					target: path,
					componentName: basename(path, '.svelte'),
					planSha256: 'c'.repeat(64),
					content: 'approved',
					sharedDependencies: []
				}
			];
			const verify = (script: string) =>
				assertUiTargetApis(
					repo.root,
					commit,
					rows,
					JSON.stringify({
						files: [{ path, content: '<script lang="ts">' + script + '</script>' }]
					})
				);
			expect(() => verify(code[i])).not.toThrow();
			const bad = [
				[
					code[0].replace('svelte', 'unknown'),
					code[0].replace('children:', 'children?:'),
					code[0].replace('children,', 'children=evil(),')
				],
				[
					code[1].replace('./HubRemindersPage.types', './Other'),
					code[1].replace('MouseEvent', 'Event'),
					code[1].replace('summary = ""', 'summary = evil()'),
					code[1] + 'type HubRemindersGroup = any;'
				],
				[
					code[2].replace('onclick?', 'onclick'),
					code[2].replace('MouseEvent', 'Event'),
					code[2] + 'type MouseEvent=any;'
				]
			];
			for (const altered of bad[i]) expect(() => verify(altered)).toThrow();
			if (i === 1) denyPinnedDrift(repo, rows);
		})
);

test('navigation and shell dependencies require exact source evidence, name and plan', () => {
	const shared = 'packages/reports/src/components/projects-sessions/hub-home/';
	const files = new Map<string, string>();
	for (const path of [
		root + 'routes/+page.svelte',
		root + 'components/projects-sessions/HubHome.svelte',
		...['HubHomeDialogs', 'HubHomeProjects', 'HubPersonalWorkspace', 'HubPagesShell'].map(
			(n) => shared + n + '.svelte'
		)
	]) {
		const bytes = readFileSync(path);
		const id = createHash('sha1')
			.update('blob ' + bytes.length + '\0')
			.update(bytes)
			.digest('hex');
		files.set(path, '100644 blob ' + id);
	}
	const project = '4d50838778b4c644ff0cba1f0f5d879ea3fa1f2b3e0b3bd9b608f543e91a272c';
	const vault = '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97';
	for (const [sha, part, name] of [
		[project, 'project-identity-actions', 'Projects'],
		[vault, 'vault-heading-controls', 'HubPagesShell']
	]) {
		expect(verifiedPageDependency(files, sha, part, name)).toBe(true);
		expect(verifiedPageDependency(files, sha, part, 'Unknown')).toBe(false);
		expect(verifiedPageDependency(files, sha, 'other', name)).toBe(false);
		expect(verifiedPageDependency(files, '0'.repeat(64), part, name)).toBe(false);
		const bad = new Map(files);
		bad.set('src/other/' + name + '.svelte', '100644 blob ' + '1'.repeat(40));
		expect(verifiedPageDependency(bad, sha, part, name)).toBe(false);
		const missing = new Map(files);
		missing.delete(root + 'components/projects-sessions/HubHome.svelte');
		expect(verifiedPageDependency(missing, sha, part, name)).toBe(false);
	}
});
