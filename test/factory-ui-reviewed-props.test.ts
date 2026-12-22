import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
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
function prepare(dir: string, change = false) {
	for (const path of [...paths, types]) {
		const file = join(dir, path);
		mkdirSync(dirname(file), { recursive: true });
		const src = readFileSync(path, 'utf8');
		writeFileSync(file, change ? src.replace('onDone?:', 'onDone:') : src);
	}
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
			if (i === 1) {
				prepare(repo.root, true);
				repo.git('add', 'packages');
				repo.git('commit', '-qm', 'change');
				expect(() => readUiTargetApis(repo.root, repo.git('rev-parse', 'HEAD'), rows)).toThrow();
			}
		})
);
