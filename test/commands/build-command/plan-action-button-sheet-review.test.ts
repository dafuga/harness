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

const visualRow = (name: string, image: string, elementIds: string[], sha256: string) => ({
	name,
	image,
	elementIds,
	verdict: 'OK',
	model: 'code',
	reason: 'ok',
	sha256
});

async function runTextButtonSheet(root: string, name: string, elements: unknown[], reason: string) {
	const [run, replies] = [join(root, name), join(root, `replies-${name}`)];
	await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
	const vis = [
		visualRow('Page', 'artboard-0.png', [], 'a'),
		visualRow('Actions', 'main-0.png', ['e1'], 'b'),
		visualRow('ActionButton', 'shared-0.png', ['e10'], 'c')
	];
	const reply = {
		inputs: { prompt: '' },
		measurement: { model: 'haiku', costUsd: 0 },
		output: {
			passed: false,
			findings: [{ category: 'part-type', parts: ['ActionButton'], reason }]
		}
	};
	await Promise.all([
		writeFile(join(run, 'artboard-0.png'), cropPng(600, 320)),
		writeFile(join(run, 'main-0.png'), cropPng(320, 80)),
		writeFile(join(run, 'shared-0.png'), cropPng(148, 40)),
		writeFile(join(run, 'elements.json'), JSON.stringify(elements)),
		writeFile(join(run, 'visual-review.json'), JSON.stringify(vis)),
		writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply))
	]);
	const plan = {
		main: [
			{ name: 'Page', description: 'Page', image: 'artboard-0.png' },
			{ name: 'Actions', description: 'Actions', image: 'main-0.png' }
		],
		shared: [sharedRow('ActionButton', 'TextButton', 'shared-0.png', ['Actions'])]
	};
	const session = { input: { name: 'Page', cwd: root, budget: 1, replies }, run, attempts: [] };
	const verdict = await runPartsSheetReview(run, 'Page', session, plan);
	const { inputs } = JSON.parse(
		await readFile(join(run, 'step-parts-sheet-review-1.json'), 'utf8')
	) as { inputs: { prompt: string } };
	return { verdict, fault: await partsSheetReviewFault(run, plan), prompt: inputs.prompt };
}

test('d2vqex #1327: partsSheetReview allows filled ActionButton matched to TextButton but rejects segmented toggle', () =>
	withTempRepo(async ({ root }) => {
		const el = (id: string, parent: string, tag: string, extra: Record<string, unknown>) => ({
			id,
			parent,
			tag,
			role: '',
			label: '',
			text: '',
			size: '148x40',
			rect: { x: 40, y: 80, width: 148, height: 40 },
			painted: true,
			trimmed: false,
			...extra
		});
		const rootEl = el('e1', '-', 'main', {
			size: '600x320',
			rect: { x: 0, y: 0, width: 600, height: 320 },
			painted: false
		});
		const filled = await runTextButtonSheet(
			root,
			'run-VvSqkq',
			[rootEl, el('e10', 'e1', 'button', { text: 'Save changes' })],
			"The tile renders a solid, filled brown 'Save changes' action button, but the metadata matches it to TextButton, which denotes a flat text-style control."
		);
		expect(filled.verdict).toEqual({ passed: true, findings: [] });
		expect(filled.fault).toBeUndefined();
		expect(filled.prompt).toMatch(/TextButton.*(?:filled|primary)|(?:filled|primary).*TextButton/i);
		const seg = [
			rootEl,
			el('e10', 'e1', 'div', { role: 'tablist' }),
			el('e11', 'e10', 'div', { role: 'tab', text: 'All' }),
			el('e12', 'e10', 'div', { role: 'tab', text: 'Active', painted: false })
		];
		const toggle = await runTextButtonSheet(
			root,
			'run-seg',
			seg,
			"The tile renders a segmented toggle ('All' / 'Active'), not a TextButton."
		);
		expect(toggle.verdict?.passed).toBe(false);
		expect(toggle.fault).toMatch(/part-type.*ActionButton/i);
	}));
