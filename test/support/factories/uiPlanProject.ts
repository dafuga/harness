import { Command } from 'commander';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { git } from './factoryDesignRepo';

const built = resolve('output/built-factories');
const section = 'plan-sections output: page main sections';

function sample(factory: string, id: string) {
	const folder = join(built, factory, 'steps', id);
	const load = (file: string) => JSON.parse(readFileSync(join(folder, file), 'utf8'));
	const rows = load('samples.json');
	const success = load('judge-rows.json').find(
		(row: { scenario?: string }) => !row.scenario || row.scenario === 'success'
	);
	return rows[success.id];
}

function fakeSubscription(root: string) {
	const replies = [];
	for (const factory of ['UIPlanFactory', 'UIBuildFactory', 'TestFactory']) {
		for (const id of readdirSync(join(built, factory, 'steps'))) {
			const reply = sample(factory, id)?.$model?.reply;
			if (!reply) continue;
			if (id === 'plan-sections')
				reply[section] = [{ id: 'header', title: 'Header', content: 'Checkout navigation' }];
			replies.push({ id, reply });
		}
	}
	writeFileSync(join(root, 'replies.json'), JSON.stringify(replies));
	writeFileSync(
		join(root, 'codex'),
		`#!${process.execPath}
const fs = require('node:fs');
if (process.argv[2] === 'login') { console.error('Logged in using ChatGPT'); process.exit(0); }
if (process.argv[2] !== 'exec' || !process.argv.includes('forced_login_method="chatgpt"')) process.exit(81);
const prompt = fs.readFileSync(0,'utf8');
const schema = JSON.parse(prompt.split('Return only JSON matching this schema: ').at(-1));
const rows = JSON.parse(fs.readFileSync(__dirname+'/replies.json','utf8'));
const row = rows.find(r=>schema.required?.every(k=>Object.hasOwn(r.reply,k)));
if(!row) process.exit(82);
fs.appendFileSync(__dirname+'/calls',row.id+'\\n');
console.log(JSON.stringify(row.reply));
`,
		{ mode: 0o700 }
	);
}

export function uiProject(root: string) {
	const bin = join(root, 'fake-bin');
	mkdirSync(bin);
	vi.stubEnv('HOME', root).stubEnv('PATH', bin + ':/usr/bin:/bin');
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file').stubEnv('GIT_CONFIG_NOSYSTEM', '1');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null').stubEnv('HARNESS_BUILD_MOCK', '0');
	fakeSubscription(bin);
	writeFileSync(
		join(bin, 'tracker'),
		`#!/bin/sh
echo "$@" >> "$HOME/tracker.log"
case "$1" in
show) echo "Latest plan review item: testitem"; echo "Rework feedback: Check header";;
note|alert) echo noted;;
*) exit 92;;
esac
`,
		{ mode: 0o700 }
	);
	git(root, 'init', '-q', '--bare', 'origin.git');
	git(root, 'remote', 'add', 'origin', join(root, 'origin.git'));
	git(root, 'switch', '-q', '-c', 'plan/testitem');
	const read = sample('UIPlanFactory', 'load-and-capture').$actions[
		'filesystem.read-design-manifest:read-design-manifest'
	];
	writeFileSync(join(root, 'manifest.json'), read.reply.content);
	writeFileSync(
		join(root, 'inputs.json'),
		JSON.stringify({
			'earlier approved board': { approved: true, id: 'prior', sections: ['header'] }
		})
	);
	git(root, 'add', 'manifest.json', 'inputs.json');
	git(root, 'commit', '-q', '-m', 'chore: synthetic design inputs');
}

export async function publicUi(verb: 'plan' | 'build', extra: string[]) {
	const program = new Command().exitOverride();
	const build = new BuildCommand();
	build.registerPlan(program);
	build.register(program);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		await program.parseAsync(
			[verb, 'ui', 'synthetic', '--item', 'testitem', '--out', resolve(verb), '--json', ...extra],
			{ from: 'user' }
		);
		return JSON.parse(String(log.mock.calls.at(-1)?.[0]));
	} finally {
		log.mockRestore();
	}
}
