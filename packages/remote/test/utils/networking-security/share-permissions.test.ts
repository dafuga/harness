import { expect, test } from 'vitest';
import type {
	ShareAction,
	ShareMemberStatus,
	ShareRole
} from '../../../src/models/networking-security/Share.types';
import { ShareError } from '../../../src/models/networking-security/ShareError';
import {
	assertShareAction,
	canWriteShareRole,
	sharePermissions,
	shareRoleRank
} from '../../../src/utils/networking-security/sharePermissions';

const ALL_ROLES = ['owner', 'editor', 'viewer'] as const;

const ALL_ACTIONS: readonly ShareAction[] = [
	'read-chain',
	'read-data',
	'write-data',
	'wrap-self-grant',
	'wrap-other-grant',
	'invite',
	'bind',
	'cancel-invite',
	'change-role',
	'revoke',
	'rotate',
	'leave'
];

const INACTIVE_STATUSES = ['declined', 'cancelled', 'revoked', 'left'] as const;

const EXPECTED_ACCEPTED: Record<ShareRole, ReadonlySet<ShareAction>> = {
	owner: new Set([
		'read-chain',
		'read-data',
		'write-data',
		'wrap-self-grant',
		'wrap-other-grant',
		'invite',
		'bind',
		'cancel-invite',
		'change-role',
		'revoke',
		'rotate'
	]),
	editor: new Set(['read-chain', 'read-data', 'write-data', 'wrap-self-grant', 'leave']),
	viewer: new Set(['read-chain', 'read-data', 'wrap-self-grant', 'leave'])
};

test('shareRoleRank orders viewer < editor < owner with exact values', () => {
	expect(shareRoleRank('viewer')).toBe(1);
	expect(shareRoleRank('editor')).toBe(2);
	expect(shareRoleRank('owner')).toBe(3);
	expect(shareRoleRank('viewer')).toBeLessThan(shareRoleRank('editor'));
	expect(shareRoleRank('editor')).toBeLessThan(shareRoleRank('owner'));
	expect(shareRoleRank('unknown' as ShareRole)).toBe(0);
});

test('canWriteShareRole permits only owner and editor', () => {
	expect(canWriteShareRole('owner')).toBe(true);
	expect(canWriteShareRole('editor')).toBe(true);
	expect(canWriteShareRole('viewer')).toBe(false);
	expect(canWriteShareRole(undefined)).toBe(false);
	expect(canWriteShareRole('unknown' as ShareRole)).toBe(false);
});

test('sharePermissions enforces the full accepted matrix for every role and action', () => {
	for (const role of ALL_ROLES) {
		for (const action of ALL_ACTIONS) {
			expect(sharePermissions(role, 'accepted', action)).toBe(EXPECTED_ACCEPTED[role].has(action));
		}
	}
});

test('sharePermissions restricts pending members to read-chain only across all roles', () => {
	for (const role of ALL_ROLES) {
		for (const action of ALL_ACTIONS) {
			expect(sharePermissions(role, 'pending', action)).toBe(action === 'read-chain');
		}
	}
});

test('sharePermissions denies all actions for declined, cancelled, revoked, and left', () => {
	for (const status of INACTIVE_STATUSES) {
		for (const role of ALL_ROLES) {
			for (const action of ALL_ACTIONS) {
				expect(sharePermissions(role, status, action)).toBe(false);
			}
		}
	}
});

test('sharePermissions fails closed on unknown role or status values', () => {
	expect(sharePermissions('superadmin' as ShareRole, 'accepted', 'read-chain')).toBe(false);
	expect(sharePermissions('owner', 'suspended' as ShareMemberStatus, 'read-chain')).toBe(false);
});

test('assertShareAction allows permitted combinations and throws ShareError FORBIDDEN otherwise', () => {
	for (const role of ALL_ROLES) {
		for (const status of ['pending', 'accepted', ...INACTIVE_STATUSES] as const) {
			for (const action of ALL_ACTIONS) {
				if (sharePermissions(role, status, action)) {
					expect(() => assertShareAction(role, status, action)).not.toThrow();
					continue;
				}
				let caught: unknown;
				try {
					assertShareAction(role, status, action);
				} catch (error) {
					caught = error;
				}
				expect(caught).toBeInstanceOf(ShareError);
				expect((caught as ShareError).code).toBe('FORBIDDEN');
			}
		}
	}
});
