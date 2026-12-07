import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	partsSheetReviewFault,
	runPartsSheetReview
} from '../../../src/commands/development-tooling/build-command/partsSheetReview';
import { withTempRepo } from '../../support/temporary';
import { cropPng } from './planApprovalFixture';

const sharedRow = (name: string, designMatch: string, image: string, usedBy: string[]) => ({
	name,
	description: name,
	usedBy,
	decision: 'reuse',
	designMatch,
	image
});

const gmyyIIPlan = (usedBy: string[]) => ({
	main: [
		['HubComputerDetailDialog', 'artboard-0.png'],
		['Health summary', 'main-0.png'],
		['Resource metrics', 'main-1.png'],
		['Running sessions', 'main-2.png']
	].map(([name, image]) => ({ name, description: name, image })),
	shared: [
		sharedRow('CardFrame', 'CardFrame', 'shared-0.png', usedBy),
		sharedRow('LabelValuePair', 'LabelValuePair', 'shared-1.png', ['Resource metrics'])
	]
});

const dupFinding = (parts: string[]) => ({
	category: 'duplicate-crop',
	parts,
	reason: `Duplicate between ${parts.join(' and ')}.`
});

test('hrgtn4 wb684m: partsSheetReview passes usedBy and exempts multi-use CardFrame wrapper', () =>
	withTempRepo(async ({ root }) => {
		const [run, replies] = [join(root, 'run-GmyyII'), join(root, 'replies-GmyyII')];
		await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
		const imgs = ['artboard-0.png', 'main-0.png', 'main-1.png', 'main-2.png', 'shared-0.png'];
		await Promise.all(imgs.map((f) => writeFile(join(run, f), cropPng(240, 120))));
		const reply = {
			inputs: { prompt: '' },
			measurement: { model: 'haiku', costUsd: 0 },
			output: { passed: false, findings: [dupFinding(['Health summary', 'CardFrame'])] }
		};
		await writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply));
		const plan = gmyyIIPlan(['Health summary', 'Resource metrics', 'Running sessions']);
		const session = {
			input: { name: 'HubComputerDetailDialog', cwd: root, budget: 1, replies },
			run,
			attempts: []
		};
		expect(await runPartsSheetReview(run, 'HubComputerDetailDialog', session, plan)).toEqual({
			passed: true,
			findings: []
		});
		expect(await partsSheetReviewFault(run, plan)).toBeUndefined();
		const { inputs } = JSON.parse(
			await readFile(join(run, 'step-parts-sheet-review-1.json'), 'utf8')
		) as { inputs: { prompt: string } };
		expect(inputs.prompt).toContain(
			'"usedBy":["Health summary","Resource metrics","Running sessions"]'
		);
		expect(inputs.prompt).toMatch(/shared wrapper frame.*ProjectCard/i);
	}));

test('hrgtn4: partsSheetReviewFault rejects single-use main CardFrame duplicate', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-single');
		await mkdir(run, { recursive: true });
		await writeFile(
			join(run, 'parts-sheet-review.json'),
			JSON.stringify({ passed: false, findings: [dupFinding(['Health summary', 'CardFrame'])] })
		);
		expect(await partsSheetReviewFault(run, gmyyIIPlan(['Health summary']))).toMatch(
			/duplicate-crop.*Health summary, CardFrame/i
		);
	}));

test('hrgtn4 jy8bv3: partsSheetReview exempts CardFrame framing shared composite ProjectCard (run-fq6pGD)', () =>
	withTempRepo(async ({ root }) => {
		const [run, replies] = [join(root, 'run-fq6pGD'), join(root, 'replies-fq6pGD')];
		await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
		const imgs = ['artboard-0.png', 'main-2.png', 'shared-2.png', 'shared-5.png'];
		await Promise.all(imgs.map((f) => writeFile(join(run, f), cropPng(240, 120))));
		const reply = {
			inputs: { prompt: '' },
			measurement: { model: 'haiku', costUsd: 0 },
			output: { passed: false, findings: [dupFinding(['ProjectCard', 'CardFrame'])] }
		};
		await writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply));
		const plan = {
			main: [
				{ name: 'HubTrackerOverviewPage', description: 'Page', image: 'artboard-0.png' },
				{ name: 'Project list', description: 'Project cards', image: 'main-2.png' }
			],
			shared: [
				{
					name: 'ProjectCard',
					description: 'Repeated project card',
					usedBy: ['Project list'],
					decision: 'new',
					designMatch: null,
					image: 'shared-2.png'
				},
				sharedRow('CardFrame', 'CardFrame', 'shared-5.png', ['ProjectCard'])
			]
		};
		const session = {
			input: { name: 'HubTrackerOverviewPage', cwd: root, budget: 1, replies },
			run,
			attempts: []
		};
		expect(await runPartsSheetReview(run, 'HubTrackerOverviewPage', session, plan)).toEqual({
			passed: true,
			findings: []
		});
		expect(await partsSheetReviewFault(run, plan)).toBeUndefined();
	}));
