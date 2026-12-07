import { expect, test, vi } from 'vitest';
import type {
	Elements,
	RenderedItem
} from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { DesignPicture } from '../../../src/commands/development-tooling/build-command/designPlanPictures.types';
import { stageSession } from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import { reviewDesignCrops } from '../../../src/commands/development-tooling/build-command/reviewDesignCrops';
import type { Label } from '../../../src/commands/development-tooling/build-command/reviewDesignCrops.types';
import { fakeCropPage, type RecordedPlanCall } from '../../support/build-plan-split-mock';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

type VisionVerdict = { problem: 'none' | 'extra' | 'clipped' | 'unrelated'; reason: string };
type Box4 = [number, number, number, number];
type Extra = { tag?: string; role?: string; text?: string; painted?: boolean };

const el = (
	id: string,
	parent: string,
	[x, y, width, height]: Box4,
	ex: Extra = {}
): RenderedItem => ({
	id,
	parent,
	tag: ex.tag ?? 'div',
	role: ex.role ?? '',
	label: '',
	text: ex.text ?? '',
	size: `${width}x${height}`,
	rect: { x, y, width, height },
	painted: ex.painted ?? false,
	trimmed: false
});

function boardPicture(width = 1440, height = 960): DesignPicture {
	const bytes = Buffer.alloc(24);
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);
	return {
		name: 'Dialog',
		file: 'artboard-0.png',
		bytes,
		sha256: 'board',
		width,
		height,
		x: 0,
		y: 0
	};
}

const hubDetailElements = (): Elements => [
	el('e1', '-', [400, 200, 640, 520], { role: 'dialog', painted: true }),
	el('e2', 'e1', [400, 200, 640, 80]),
	el('e3', 'e2', [426, 222, 200, 24], { tag: 'h1', text: 'dcnuc3' }),
	el('e5', 'e1', [400, 280, 640, 440]),
	el('e6', 'e5', [426, 300, 588, 120], { painted: true }),
	el('e7', 'e6', [442, 314, 400, 20], { text: 'High memory' }),
	el('e9', 'e5', [426, 438, 588, 120], { painted: true }),
	el('e10', 'e9', [442, 452, 556, 24], { text: 'RAM 4 GB free' }),
	el('e11', 'e5', [426, 576, 588, 112], { painted: true }),
	el('e12', 'e11', [442, 590, 160, 20], { tag: 'h2', text: 'Running sessions' })
];

const vaultLoginElements = (): Elements => [
	el('e1', '-', [800, 0, 640, 800], { tag: 'section', painted: true }),
	el('e2', 'e1', [800, 80, 640, 500]),
	el('e3', 'e2', [828, 108, 584, 260]),
	el('e4', 'e3', [828, 108, 80, 16], { tag: 'h2', text: 'Login' }),
	el('e5', 'e3', [828, 134, 584, 234], { painted: true }),
	el('e6', 'e5', [848, 154, 544, 24], { text: 'Add a login for npm' }),
	el('e8', 'e2', [828, 392, 584, 150]),
	el('e9', 'e8', [828, 392, 584, 46], { tag: 'button', text: 'Add with Face ID', painted: true })
];

function runCardReview(opts: {
	name: string;
	elements: Elements;
	board?: DesignPicture;
	labels: Label[];
	picks: Record<string, string[]>;
	verdicts?: Record<string, VisionVerdict>;
}) {
	return withTempDir('card-frame-', async (root) => {
		const board = opts.board ?? boardPicture();
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedPlanCall) => {
			if (req.prompt.startsWith('Select rendered elements')) {
				const parts = JSON.parse(
					req.prompt
						.split('\n')
						.find((l) => l.startsWith('Parts: '))!
						.slice(7)
				) as { name: string }[];
				return {
					model: req.model,
					costUsd: 0.001,
					data: { items: parts.map((p) => ({ name: p.name, ids: opts.picks[p.name] ?? ['e6'] })) }
				};
			}
			const rows = JSON.parse(
				req.prompt
					.split('\n')
					.find((l) => l.startsWith('Rows: '))!
					.slice(6)
			) as { name: string }[];
			const ok: VisionVerdict = { problem: 'none', reason: 'Visible content' };
			return {
				model: req.model,
				costUsd: 0.001,
				data: { items: rows.map((r) => ({ name: r.name, ...(opts.verdicts?.[r.name] ?? ok) })) }
			};
		});
		const session = stageSession({ name: opts.name, cwd: root, budget: 2 }, root);
		const page = fakeCropPage() as unknown as Parameters<typeof reviewDesignCrops>[0]['page'];
		return reviewDesignCrops(
			{ page, session, board, elements: opts.elements, layouts: [] },
			opts.labels
		);
	});
}

const hubLabels = (shared: Label): Label[] => [
	{ name: 'HubComputerDetailDialog', description: 'Entire dialog', file: 'artboard-0.png' },
	{ name: 'Health summary', description: 'Capacity status card', file: 'main-0.png' },
	{ name: 'Resource breakdown', description: 'RAM and CPU card', file: 'main-1.png' },
	{ name: 'Running sessions', description: 'Sessions card', file: 'main-2.png' },
	shared
];

const cardFrameLabel: Label = {
	name: 'Card frame',
	description: 'Reusable rounded card container',
	usedBy: ['Health summary', 'Resource breakdown', 'Running sessions'],
	file: 'shared-0.png'
};

const hubPicks = (cardIds: string[]) => ({
	'Health summary': ['e6'],
	'Resource breakdown': ['e9'],
	'Running sessions': ['e11'],
	'Card frame': cardIds
});

test('Card frame resolves to a valid painted card container when model picks unpainted multi-section body wrapper', async () => {
	const result = await runCardReview({
		name: 'HubComputerDetailDialog',
		elements: hubDetailElements(),
		labels: hubLabels(cardFrameLabel),
		picks: hubPicks(['e5'])
	});
	const card = result.visual.find((v) => v.name === 'Card frame');
	expect(card?.verdict).not.toBe('rejected');
	expect(card?.elementIds).toEqual(['e6']);
	expect(card?.image).toBe('shared-0.png');
});

test('Card frame cropped cleanly to its wrapped section card passes when vision reviewer flags interior contents as extra', async () => {
	const result = await runCardReview({
		name: 'HubComputerDetailDialog',
		elements: hubDetailElements(),
		labels: hubLabels(cardFrameLabel),
		picks: hubPicks(['e6']),
		verdicts: {
			'Card frame': { problem: 'extra', reason: 'Shows health summary text inside the card frame' }
		}
	});
	const card = result.visual.find((v) => v.name === 'Card frame');
	expect(card?.verdict).not.toBe('rejected');
	expect(card?.elementIds).toEqual(['e6']);
});

test('Card frame resolves to painted card descendant inside an unpainted Login section (VaultAddLoginDialog pattern)', async () => {
	const result = await runCardReview({
		name: 'VaultAddLoginDialog',
		elements: vaultLoginElements(),
		board: boardPicture(1440, 800),
		labels: [
			{ name: 'VaultAddLoginDialog', description: 'Entire dialog', file: 'artboard-0.png' },
			{ name: 'Login details', description: 'Heading and login card', file: 'main-0.png' },
			{ name: 'Dialog actions', description: 'Action buttons', file: 'main-1.png' },
			{
				name: 'Card frame',
				description: 'Reusable card container',
				usedBy: ['Login details'],
				file: 'shared-0.png'
			}
		],
		picks: { 'Login details': ['e3'], 'Dialog actions': ['e8'], 'Card frame': ['e2'] }
	});
	const card = result.visual.find((v) => v.name === 'Card frame');
	expect(card?.verdict).not.toBe('rejected');
	expect(card?.elementIds).toEqual(['e5']);
});

test('non-wrapper shared components still fail when no valid element selection is cropped', async () => {
	const picks = { ...hubPicks([]), 'Status chip': ['e5'] };
	const label: Label = {
		name: 'Status chip',
		description: 'Status pill',
		usedBy: ['Health summary'],
		file: 'shared-0.png'
	};
	await expect(
		runCardReview({
			name: 'HubComputerDetailDialog',
			elements: hubDetailElements(),
			labels: hubLabels(label),
			picks
		})
	).rejects.toThrow(
		'Visual verification failed: Status chip — No valid element selection was cropped for this part.'
	);
});

test('Card frame is still rejected when vision reviewer reports clipped or unrelated', async () => {
	await expect(
		runCardReview({
			name: 'HubComputerDetailDialog',
			elements: hubDetailElements(),
			labels: hubLabels(cardFrameLabel),
			picks: hubPicks(['e6']),
			verdicts: { 'Card frame': { problem: 'clipped', reason: 'Bottom border missing' } }
		})
	).rejects.toThrow('Visual verification failed: Card frame — Bottom border missing');
});
