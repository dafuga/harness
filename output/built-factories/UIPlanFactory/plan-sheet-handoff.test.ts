import { expect, test } from 'vitest';
import { executePlanSections } from './steps/plan-sections/plan-sections';
import { executePlanShared } from './steps/plan-shared/plan-shared';
import { executeSelectAndCrop } from './steps/select-and-crop/select-and-crop';

const input = {
	'infer-data output': 'unread count',
	'plan-sections output': [{ id: 'header', title: 'Header', content: 'Messages' }],
	'plan-shared output': [{ name: 'Badge' }],
	'shared library index': [{ name: 'Badge', path: 'src/shared/Badge.svelte' }],
	'DOM element inventory': [{ tag: 'header' }],
	'artboard captures': [{ id: 'desk', width: 600, height: 400 }]
};

function capture(reply: Record<string, unknown>) {
	const calls: string[] = [];
	const call = async () => {
		throw Error('unexpected tool call');
	};
	return {
		calls,
		ai: { call },
		'ai.call': call,
		tools: {},
		model: async ({ prompt }: { prompt: string }) => {
			calls.push(prompt);
			return reply;
		}
	};
}

test.each([
	[
		'plan-sections',
		executePlanSections,
		{ 'plan-sections output: page main sections': input['plan-sections output'] }
	],
	[
		'plan-shared',
		executePlanShared,
		{ 'plan-shared output: shared components': input['plan-shared output'] }
	]
] as const)(
	'%s requests build metadata and repository-relative Svelte paths',
	async (_, execute, reply) => {
		const deps = capture(reply);
		await execute(input, deps);
		for (const field of ['componentName', 'sharedDependencies', '.svelte', 'content', 'path'])
			expect(deps.calls[0]).toContain(field);
	}
);

test('selection requests exact sheet keys and unambiguous source artboards', async () => {
	const reply = {
		'selected DOM elements per main section and shared component': {
			header: { selector: 'header', artboardId: 'desk' },
			Badge: { selector: '.badge', artboardId: 'desk' }
		},
		'union bounding box crops': {
			header: { artboardId: 'desk', x: 1, y: 2, width: 30, height: 24 },
			Badge: { artboardId: 'desk', x: 2, y: 3, width: 8, height: 7 }
		}
	};
	const deps = capture(reply);
	expect(await executeSelectAndCrop(input, deps)).toEqual(reply);
	expect(deps.calls[0], 'require two flat maps').toMatch(/two flat maps/i);
	expect(deps.calls[0]).not.toMatch(/nested shared components/i);
	for (const text of ['artboardId', 'section id', 'shared components', 'width', 'height'])
		expect(deps.calls[0]).toContain(text);
});
