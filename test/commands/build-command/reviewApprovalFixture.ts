import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import { mockDesignModel } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import type { DesignTrackerCall } from '../../../src/commands/development-tooling/build-command/designReviewPost.types';
import type { TemporaryRepo } from '../../support/temporary.types';

const tinyPng = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

export function drawMockDesign(root: string, page: string, call: DesignTrackerCall) {
	return drawPageDesign(
		root,
		page,
		{},
		{ call, publisher: designCanvasPublisher(root), model: mockDesignModel('success') }
	);
}

export async function publishAndPostPlan(
	repository: TemporaryRepo,
	info: { page: string; designRevision: string; approvalItem: string; call: DesignTrackerCall }
) {
	const { root, git } = repository;
	const { page, designRevision, approvalItem, call } = info;
	const folder = `output/build-plans/${page}/run-1`;
	await mkdir(join(root, folder), { recursive: true });
	await writeFile(join(root, folder, 'crop.png'), tinyPng);
	await writeFile(
		join(root, folder, 'run.json'),
		JSON.stringify(
			{
				result: {
					name: page,
					designRevision,
					approvalItem,
					main: [{ name: 'Page shell', description: 'Main', usedBy: [], image: 'crop.png' }],
					shared: [],
					data: []
				}
			},
			null,
			2
		) + '\n'
	);
	git('add', '-f', folder);
	git('add', `designs/pages/${page}.json`);
	git('commit', '-qm', `plan ${page}`);
	const commit = git('rev-parse', 'HEAD');
	git('update-ref', `refs/harness/build-plans/${commit}`, commit);
	await writeFile(
		join(root, folder, 'publication.json'),
		JSON.stringify({ commit, ref: `refs/harness/build-plans/${commit}` }, null, 2) + '\n'
	);
	const posted = await postPlanReview(
		root,
		{
			name: page,
			folder,
			main: [{ name: 'Page shell', usedBy: [], image: 'crop.png' }],
			shared: []
		},
		{ call, readColourRoles: async () => ({ roles: [] }) }
	);
	return { folder, commit, review: { item: posted.item, question: posted.question } };
}
