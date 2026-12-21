// @harness-uid u_fefvpjsale
import { describe, expect, it } from 'vitest';
import { requireOwnerWebOrProjectsApp as check } from '../../src/modules/requireOwnerWebOrProjectsApp';

describe('requireOwnerWebOrProjectsApp', () => {
	it('allows the owner on each allowed session', () => {
		for (const session of [
			{ actor: { id: 'owner-1' }, kind: 'browser' },
			{ actor: { id: 'owner-1' }, kind: 'native', resource: 'projects' }
		])
			expect(check(session, 'owner-1')).toBe('allowed');
	});
	it('refuses a missing session, another actor and a blank or missing owner', () => {
		const session = { actor: { id: 'owner-1' }, kind: 'browser' };
		expect(check(null, 'owner-1')).toBe('no-session');
		expect(check(session, 'owner-2')).toBe('not-owner');
		expect(check(session, undefined)).toBe('not-owner');
		expect(check({ ...session, actor: { id: ' ' } }, ' ')).toBe('not-owner');
	});
	it('refuses the owner on any other session', () => {
		for (const session of [
			{ actor: { id: 'owner-1' }, kind: 'native', resource: 'sync' },
			{ actor: { id: 'owner-1' }, kind: 'native' },
			{ actor: { id: 'owner-1' }, kind: 'agent', resource: 'projects' }
		])
			expect(check(session, 'owner-1')).toBe('wrong-scope');
	});
});
