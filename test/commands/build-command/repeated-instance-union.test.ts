import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { dropRepeatedInstanceUnions } from '../../../src/commands/development-tooling/build-command/repeatedInstanceUnion';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';

const fixtureDir = join(
	process.cwd(),
	'test/commands/build-command/fixtures/vault-settings-union-c43exn'
);

const loadElements = async (): Promise<Elements> =>
	JSON.parse(await readFile(join(fixtureDir, 'elements.json'), 'utf8'));

const pic = (name: string, file: string) => ({
	name,
	file,
	x: 0,
	y: 0,
	width: 100,
	height: 40,
	sha256: 'abc',
	bytes: Buffer.alloc(0)
});

const vis = (name: string, image: string, elementIds: string[], separate = false) => ({
	name,
	image,
	elementIds,
	separate,
	verdict: 'OK' as const,
	problem: 'none' as const,
	reason: 'OK',
	model: 'claude-haiku-5-5',
	sha256: 'abc',
	priorFailures: [],
	retries: []
});

const shared = (name: string, usedBy: string[]) => ({
	name,
	description: name,
	usedBy,
	decision: 'new' as const,
	library: ''
});

function vaultRunFixture(): { stages: PlanSections; review: Review } {
	const stages: PlanSections = {
		main: {
			sections: [
				{ name: 'Vault header', description: 'Header row' },
				{ name: 'Vault actions bar', description: 'Actions bar' },
				{ name: 'Trusted computers list', description: '3 computer cards + footnote' },
				{ name: 'Connection status badge', description: '3 pills across cards' }
			]
		},
		shared: {
			components: [
				shared('Section heading', ['Vault header']),
				shared('Action button', ['Vault actions bar']),
				shared('Card frame', ['Computer card']),
				shared('Computer card', ['Trusted computers list']),
				shared('Computer entry list', ['Trusted computers list']),
				shared('Status pill', ['Connection status badge', 'Computer card', 'Vault header'])
			]
		}
	};
	const review: Review = {
		pictures: [
			pic('VaultSettingsPage', 'artboard-0.png'),
			pic('Vault header', 'main-0.png'),
			pic('Vault actions bar', 'main-1.png'),
			pic('Trusted computers list', 'main-2.png'),
			pic('Connection status badge', 'main-3.png'),
			pic('Section heading', 'shared-0.png'),
			pic('Action button', 'shared-1.png'),
			pic('Card frame', 'shared-2.png'),
			pic('Computer card', 'shared-3.png'),
			pic('Computer entry list', 'shared-4.png'),
			pic('Status pill', 'shared-5.png')
		],
		visual: [
			vis('VaultSettingsPage', 'artboard-0.png', []),
			vis('Vault header', 'main-0.png', ['e53']),
			vis('Vault actions bar', 'main-1.png', ['e62']),
			vis('Trusted computers list', 'main-2.png', ['e70', 'e101']),
			vis('Connection status badge', 'main-3.png', ['e79', 'e89', 'e99'], true),
			vis('Section heading', 'shared-0.png', ['e54']),
			vis('Action button', 'shared-1.png', ['e63']),
			vis('Card frame', 'shared-2.png', ['e71']),
			vis('Computer card', 'shared-3.png', ['e71']),
			vis('Computer entry list', 'shared-4.png', ['e70']),
			vis('Status pill', 'shared-5.png', ['e79'])
		]
	};
	return { stages, review };
}

function siblingCardsFixture(): { stages: PlanSections; review: Review } {
	const stages: PlanSections = {
		main: {
			sections: [
				{ name: 'Vault actions', description: 'Two standalone buttons' },
				{ name: 'Connection status badge', description: 'Pills inside sibling ComputerCards' }
			]
		},
		shared: {
			components: [
				shared('Action button', ['Vault actions']),
				shared('Computer card', ['VaultSettingsPage']),
				shared('Status pill', ['Connection status badge'])
			]
		}
	};
	const review: Review = {
		pictures: [
			pic('VaultSettingsPage', 'artboard-0.png'),
			pic('Vault actions', 'main-0.png'),
			pic('Connection status badge', 'main-1.png'),
			pic('Action button', 'shared-0.png'),
			pic('Computer card', 'shared-1.png'),
			pic('Status pill', 'shared-2.png')
		],
		visual: [
			vis('VaultSettingsPage', 'artboard-0.png', []),
			vis('Vault actions', 'main-0.png', ['e63', 'e66']),
			vis('Connection status badge', 'main-1.png', ['e79', 'e89', 'e99'], true),
			vis('Action button', 'shared-0.png', ['e63']),
			vis('Computer card', 'shared-1.png', ['e71']),
			vis('Status pill', 'shared-2.png', ['e79'])
		]
	};
	return { stages, review };
}

describe('dropRepeatedInstanceUnions', () => {
	test('drops Connection status badge on run-UxXiB3 fixture while keeping Trusted computers list', async () => {
		const elements = await loadElements();
		const splitParts: unknown[] = JSON.parse(
			await readFile(join(fixtureDir, 'split-parts.json'), 'utf8')
		);
		expect(splitParts).toEqual([]);
		const { stages, review } = vaultRunFixture();
		const removed = dropRepeatedInstanceUnions(elements, stages, review, 'VaultSettingsPage');
		expect(removed).toEqual(['main-3.png']);
		expect(stages.main.sections.map((s) => s.name)).toEqual([
			'Vault header',
			'Vault actions bar',
			'Trusted computers list'
		]);
		expect(review.pictures.map((p) => p.name)).not.toContain('Connection status badge');
		expect(review.visual.map((v) => v.name)).not.toContain('Connection status badge');
		const statusPill = stages.shared.components.find((c) => c.name === 'Status pill');
		expect(statusPill?.usedBy).toEqual(['Computer card', 'Vault header']);
	});

	test('keeps standalone shared unions and drops pills inside sibling cards without a list wrapper', async () => {
		const elements = await loadElements();
		const { stages, review } = siblingCardsFixture();
		const removed = dropRepeatedInstanceUnions(elements, stages, review, 'VaultSettingsPage');
		expect(removed).toEqual(['main-1.png']);
		expect(stages.main.sections.map((s) => s.name)).toEqual(['Vault actions']);
		const statusPill = stages.shared.components.find((c) => c.name === 'Status pill');
		expect(statusPill?.usedBy).toEqual(['Computer card']);
	});
});
