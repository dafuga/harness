import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';

export const item = 'UI-1042';
export const branch = 'build/' + item;
export const receipt = {
	item,
	branch,
	from: 'main',
	file: 'build.json',
	status: 'initial',
	mock: false,
	parts: ['card']
};

export function targetPrepareRequest(repo: TemporaryRepo) {
	const approvedPlan = {
		schemaVersion: 1,
		name: 'Card',
		parts: ['card'],
		sections: [{ id: 'card', content: 'Show card', path: 'src/Card.svelte' }],
		shared: []
	};
	const bytes = JSON.stringify(approvedPlan, null, 2) + '\n';
	mkdirSync(join(repo.root, 'src'), { recursive: true });
	writeFileSync(join(repo.root, 'plan.json'), bytes);
	writeFileSync(join(repo.root, 'src/Card.svelte'), '<p>Card</p>');
	repo.git('add', '.');
	repo.git('commit', '-qm', 'plan');
	const planCommit = repo.git('rev-parse', 'HEAD');
	const planSha256 = createHash('sha256').update(bytes).digest('hex');
	const plan = { item, name: 'Card', branch, target: 'page', from: planCommit, parts: ['card'] };
	const request = {
		item,
		buildName: 'Card',
		planPath: 'plan.json',
		planCommit,
		planSha256,
		approvedPlan,
		plan,
		targets: ['page']
	};
	return { request, planSha256 };
}
