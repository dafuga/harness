import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { validateFactorySpec } from '../packages/factory-runtime/src';

const path = 'designs/factories/PrototypeFactory/factory.json';
const design = JSON.parse(readFileSync(path, 'utf8'));

it('keeps new and extension flows behind the same design review before page planning', () => {
	const result = validateFactorySpec(design);
	expect(result.errors).toEqual([]);
	expect(result.valid).toBe(true);
	const steps = ['validate-request', 'draw-pages', 'self-review-design'];
	expect(design.flows).toMatchObject([
		{ name: 'new-design', steps },
		{ name: 'extend-design', steps }
	]);
	expect(design.steps).toMatchObject([
		{ kind: 'code', inputs: ['requestText', 'previousDesign'] },
		{ kind: 'ai', ai: { tools: [] }, outputs: ['draftDesign'] },
		{
			kind: 'code',
			inputs: ['draftDesign', 'previousDesign'],
			outputs: ['approvedDesign', 'changedPageIds']
		}
	]);
	expect(design.permissions).toMatchObject([{ action: 'ai:inference', limits: { maxPerRun: 1 } }]);
});
