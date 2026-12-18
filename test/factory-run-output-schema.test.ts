import { expect, it } from 'vitest';
import { inferOutputSchema } from '../src/commands/development-tooling/factory-command/factoryRunOutputSchema';

it('treats heterogeneous array fields like ai vs code steps as optional in inferred schemas', () => {
	const sample = [
		{ id: 'draft', kind: 'ai', ai: { model: 'muse-ember-1.1' } },
		{ id: 'save', kind: 'code' }
	];
	const schema = inferOutputSchema(sample, 'factory.steps', new Set());
	expect(schema.safeParse([{ id: 'read', kind: 'code' }]).success).toBe(true);
	expect(
		schema.safeParse([{ id: 'draw', kind: 'ai', ai: { model: 'muse-ember-1.1' } }]).success
	).toBe(true);
	expect(schema.safeParse([{ kind: 'code' }]).success).toBe(false);
});
