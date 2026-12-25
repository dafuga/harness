import { expect, test } from 'vitest';
import { requireCommittable } from '../src/commands/development-tooling/factory-command/FactoryPlanFactory.commit';

const passed = { planJson: { coverage: { complete: true } }, root: '/nowhere', checkedDesign: {} };

test.each([undefined, '', 'it-980', 'Plan factory DoorLock', 'x:main', ' abc123', 'abcde'])(
	'the plan commit refuses the item %j',
	(item) => {
		expect(() => requireCommittable('DoorLock', item, passed)).toThrow('no item');
	}
);

test.each([undefined, {}, { coverage: { complete: false } }, { coverage: { complete: 'yes' } }])(
	'the plan commit refuses the report %j',
	(planJson) => {
		expect(() => requireCommittable('DoorLock', 'abc123', { ...passed, planJson })).toThrow(
			'no passed coverage report'
		);
	}
);

test('a tracker id and a passed report reach the design comparison', () => {
	expect(() => requireCommittable('DoorLock', 'abc123', passed)).toThrow('Missing factory design');
});
