import { describe, expect, it } from 'vitest';
import { checkAccess } from '../src/workflows/factory-line/modules/checkAccess';

const owner = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const session = (kind: string, resource?: string, id = 'owner-1') => ({
	actor: { id },
	kind,
	resource
});

describe('check-access', () => {
	it('allows the listed pairs for the owner only', () => {
		expect(owner(session('browser'), 'owner-1')).toEqual({ allowed: true, actorId: 'owner-1' });
		expect(owner(session('native', 'projects'), 'owner-1').allowed).toBe(true);
	});
	it('names why it refuses', () => {
		const reasons = [
			owner(session('browser'), undefined),
			owner(session('browser', undefined, ' '), ' '),
			owner(null, 'owner-1'),
			owner(session('browser'), 'owner-2'),
			owner(session('native'), 'owner-1'),
			owner(session('agent', 'projects'), 'owner-1')
		].map((decision) => (decision.allowed ? 'allowed' : decision.reason));
		expect(reasons).toEqual([
			'not-configured',
			'not-configured',
			'no-session',
			'not-owner',
			'wrong-scope',
			'wrong-scope'
		]);
	});
	it('takes any signed-in actor with a real id when told to', () => {
		const anyone = checkAccess({
			who: 'signed-in',
			allow: [{ kind: 'browser', resource: 'projects' }]
		});
		expect(anyone(session('browser', 'projects', 'someone')).allowed).toBe(true);
		expect(anyone(session('browser', 'projects', ' ')).allowed).toBe(false);
		expect(anyone(session('browser')).allowed).toBe(false);
	});
	it('refuses unknown, empty or missing settings when built', () => {
		for (const settings of [
			{},
			{ who: 'owner', allow: [] },
			{ who: 'owner', allow: [{}] },
			{ who: 'anyone', allow: [{ kind: 'browser' }] },
			{ who: 'owner', allow: [{ kind: 'browser' }], extra: true }
		])
			expect(() => checkAccess(settings as never)).toThrow('Invalid check-access settings');
	});
});

it('a session without an actor id is refused, not thrown on', () => {
	for (const who of ['owner', 'signed-in'] as const) {
		const check = checkAccess({ who, allow: [{ kind: 'browser' }] });
		for (const actor of [{}, undefined, { id: 7 }])
			expect(check({ kind: 'browser', actor } as never, 'owner-1')).toEqual({
				allowed: false,
				reason: 'not-owner'
			});
	}
});

it('public lets anyone in without an actor id, and must say why', () => {
	const open = checkAccess({ who: 'public', why: 'a released file' });
	for (const input of [null, undefined, { kind: 'browser', actor: { id: 'someone' } }])
		expect(open(input)).toEqual({ allowed: true, actorId: '' });
	for (const settings of [
		{ who: 'public' },
		{ who: 'public', why: '  ' },
		{ who: 'public', why: 'x', allow: [{ kind: 'browser' }] },
		{ who: 'owner', allow: [{ kind: 'browser' }], why: 'x' }
	])
		expect(() => checkAccess(settings as never)).toThrow('Invalid check-access settings');
});
