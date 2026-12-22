import { expect, it } from 'vitest';
import { checkOwnComputerKey } from '../src/workflows/factory-line/modules/checkOwnComputerKey';

const check = checkOwnComputerKey((key) => key === 'cancelled');
const own = { verified: 'node' as const, key: 'live' };

it('lets a named computer in on its own live key', () => {
	expect(check(own, 'mac-a')).toEqual({ allowed: true, computer: 'mac-a' });
});

it('refuses a cancelled, shared, admin, unsigned or unnamed caller', () => {
	const refused = [
		check({ verified: 'node', key: 'cancelled' }, 'mac-a'),
		check({ verified: 'shared', key: 'live' }, 'mac-a'),
		check({ verified: 'admin', key: 'live' }, 'mac-a'),
		check(undefined, 'mac-a'),
		check(own, ''),
		check(own, null),
		check(own, undefined)
	];
	expect(refused).toEqual(refused.map(() => ({ allowed: false })));
});

it('cannot be built without a cancelled-key lookup', () => {
	expect(() => checkOwnComputerKey(undefined as never)).toThrow(
		'Invalid check-own-computer-key settings'
	);
});
