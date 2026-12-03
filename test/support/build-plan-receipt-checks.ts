import { readFile } from 'node:fs/promises';
import { expect } from 'vitest';
import { sharedParts } from './build-plan-fixture';

// Names, users and library fields the first model got slightly wrong are settled by code.
export function checkSharedBookkeeping(
	shared: { name: string; decision: string; designMatch: unknown; usedBy: string[] }[]
) {
	expect(shared.map((s) => [s.name, s.decision, s.designMatch])).toEqual([
		['Send button', 'reuse', 'Action button'],
		...sharedParts.slice(1).map((name) => [name, 'new', null])
	]);
	// A user that names no listed part falls back to the page itself.
	const page = 'ExamplePage';
	const users = ['Message actions', 'Message actions', page, 'Message actions'];
	users.push(...Array<string>(5).fill(page), 'First panel', ...Array<string>(10).fill(page));
	expect(shared.map((s) => s.usedBy.join())).toEqual(users);
}

export async function checkModelReceipts(file: (name: string) => string) {
	for (const stage of ['data', 'main', 'shared']) {
		const receipt = JSON.parse(await readFile(file('step-' + stage + '-1.json'), 'utf8'));
		expect(receipt.validation).toBe('passed');
		expect(receipt.inputs.images.length).toBe(0);
		expect(receipt.measurement).toMatchObject({
			stage,
			model: 'claude-haiku-5-5',
			attempt: 1,
			costUsd: 0
		});
	}
}
