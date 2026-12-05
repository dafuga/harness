import { describe, expect, test } from 'vitest';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { layoutFiles } from './buildLayoutFixture';

const cardFrame = `${layoutFiles}/CardFrame.svelte`;

async function judgeVariant(pageName: string, paddingFor: (variant?: string) => number[]) {
	const box = { x: 0, y: 0, width: 200, height: 80 };
	const padding = pageName === 'HubRemindersPage' ? [16, 20, 16, 20] : [14, 16, 14, 16];
	const rows = {
		part: 'Content card frame',
		box,
		rows: [],
		style: { id: 'e42', width: 200, height: 80, padding }
	};
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({
			example: { padded: true },
			examples: { HubRemindersPage: { padded: true, variant: 'roomy' } },
			html: (p: { variant?: string }) => ({ head: '', body: `v=${p.variant ?? 'default'}` })
		}),
		snippet: (html: string) => html,
		styles: async () => ''
	};
	const page = {
		look: async (look: { html: string; values: string[] }) => ({
			rows: [],
			values: look.values.map(() => 'text'),
			built: [0, 0, 200, 80],
			root: { width: 200, height: 80, padding: paddingFor(/v=(\w+)/.exec(look.html)?.[1]) },
			texts: []
		})
	};
	const input = {
		repo: '.',
		kind: 'component',
		target: cardFrame,
		rows,
		out: '.',
		stem: 'part',
		picture: { crop: '/no/crop.png', must: false },
		pageName
	};
	return judgePart(input as never, { renderer, page } as unknown as PartTools);
}

describe('mock judging of old and new CardFrame variants (rw1amkw9k8)', () => {
	test('judges both variants and fails the old variant if default padding regresses', async () => {
		const pad = (v?: string) => (v === 'roomy' ? [16, 20, 16, 20] : [14, 16, 14, 16]);
		expect((await judgeVariant('HubHomePage', pad)).verdict).toBe('pass');
		expect((await judgeVariant('HubRemindersPage', pad)).verdict).toBe('pass');
		const broken = await judgeVariant('HubHomePage', () => [16, 20, 16, 20]);
		expect(broken.verdict).toBe('fail');
		expect(broken.failures[0].expected).toContain('padding 14px 16px 14px 16px');
	});
});
