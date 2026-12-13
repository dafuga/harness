import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';

export const sha = (text: string) => createHash('sha256').update(text).digest('hex');
export const path = 'src/Panel.svelte';
export const props = {
	scope: 'primary',
	entries: [{ label: 'test only', value: 42 }],
	slot: { snippetText: 'Fixture only' }
};
export const frame = {
	path: 'src/Frame.svelte',
	props: { title: 'Title', rows: [{ label: 'One', count: 1 }] }
};
export function setupFixture({ root, git }: TemporaryRepo, slot = 'slot?:Snippet') {
	const item = 'sample',
		name = 'Example',
		planPath = 'plans/plan.json';
	const section = { id: 'overview', componentName: 'Panel', path };
	const shared = { name: 'Frame', componentName: 'Frame', path: frame.path };
	const approvedPlan = {
		schemaVersion: 1,
		item,
		name,
		parts: ['overview', 'Frame'],
		sections: [section],
		shared: [shared]
	};
	const plan = JSON.stringify(approvedPlan);
	writeTargets(root, slot);
	writeFileSync(join(root, planPath), plan);
	git('add', 'src', 'plans');
	git('commit', '-qm', 'typed targets');
	const planCommit = git('rev-parse', 'HEAD'),
		planSha256 = sha(plan),
		designBindingSha256 = sha('design');
	const binding = {
		approvedPlan,
		item,
		buildName: name,
		planCommit,
		planSha256,
		planPath,
		designBindingSha256
	};
	const document = {
		item,
		name,
		planCommit,
		planSha256,
		designBindingSha256,
		targets: [{ path, props }, frame]
	};
	const dir = join(root, 'output', 'build-approvals', item, planSha256);
	mkdirSync(dir, { recursive: true });
	const file = join(dir, 'visual-fixture.json');
	function pin(value: unknown = document) {
		const bytes = typeof value === 'string' ? value : JSON.stringify(value);
		writeFileSync(file, bytes);
		return sha(bytes);
	}
	const row = { part: section.id, path, target: path, planSha256 };
	const request = { ...binding, ...row, 'prepared-targets': [row] };
	return { file, dir, document, binding, pin, request };
}

function writeTargets(root: string, slot: string) {
	mkdirSync(join(root, 'src'));
	mkdirSync(join(root, 'plans'));

	writeFileSync(
		join(root, path),
		'<script lang="ts">let {scope,entries,slot}:{scope:Scope;entries:Entry[];' +
			slot +
			'}=$props();</script>'
	);
	writeFileSync(
		join(root, frame.path),
		'<script lang="ts">let {title,rows}:{title:string;rows:{label:string;count:number}[]}=$props();</script>'
	);
}
