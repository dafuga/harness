import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';
import { sha } from './uiFixtureLoader';

export const path = 'src/Inbox.svelte';
export const type = '{ author: string; title: string; state: string }[]';
export const contract = [{ name: 'entries', type, optional: false }];
export const props = {
	entries: [{ author: 'private author', title: 'private title', state: 'pending' }]
};
export const target = { path, contract, props };
export const production = `<script lang="ts">let { entries = [] }: { entries: ${type} } = $props();</script>
<section data-part="summary">{#each entries as entry}<p>{entry.title}</p>{/each}</section>`;
export const code = (content = production) => JSON.stringify({ files: [{ path, content }] });

export function project({ root, git }: TemporaryRepo, existing?: string) {
	const item = 'sample',
		name = 'Inbox',
		planPath = 'plans/plan.json';
	const section = { id: 'summary', path, componentName: 'Inbox' };
	const approvedPlan = {
		schemaVersion: 1,
		item,
		name,
		parts: [section.id],
		sections: [section],
		shared: []
	};
	const plan = JSON.stringify(approvedPlan);
	mkdirSync(join(root, 'src'));
	mkdirSync(join(root, 'plans'));
	writeFileSync(join(root, planPath), plan);
	if (existing !== undefined) writeFileSync(join(root, path), existing);
	git('add', 'src', 'plans');
	git('commit', '-qm', 'plan');
	const planCommit = git('rev-parse', 'HEAD'),
		planSha256 = sha(plan),
		designBindingSha256 = sha('design');
	const scope = { item, name, planCommit, planSha256, designBindingSha256 };
	const binding = { ...scope, approvedPlan, buildName: name, planPath };
	const dir = join(root, 'output', 'build-approvals', item, planSha256);
	mkdirSync(dir, { recursive: true });
	function pin(targets: unknown = [target]) {
		const bytes = JSON.stringify({ ...scope, targets });
		writeFileSync(join(dir, 'visual-fixture.json'), bytes);
		return sha(bytes);
	}
	const row = {
		part: section.id,
		componentName: section.componentName,
		path,
		target: path,
		planSha256,
		content: 'instructions',
		sharedDependencies: []
	};
	const request = { ...binding, ...row, 'prepared-targets': [row], 'ui-part-code': code() };
	return { binding, pin, request, row };
}
