// @harness-uid u_hluxmpdzdm
import type {
	ShareAction,
	ShareMemberStatus,
	ShareRole
} from '../../models/networking-security/Share.types';
import { ShareError } from '../../models/networking-security/ShareError';

const ROLE_RANK: Record<ShareRole, number> = {
	viewer: 1,
	editor: 2,
	owner: 3
};

const ROLE_ACTIONS: Record<ShareRole, ReadonlySet<ShareAction>> = {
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

/** Numeric privilege rank for share roles: viewer (1) < editor (2) < owner (3). */
export function shareRoleRank(role: ShareRole): number {
	return ROLE_RANK[role] ?? 0;
}

/** True when a member with `role` and `status` is permitted to perform `action`. */
export function sharePermissions(
	role: ShareRole,
	status: ShareMemberStatus,
	action: ShareAction
): boolean {
	if (status === 'pending') {
		return action === 'read-chain';
	}
	if (status !== 'accepted') {
		return false;
	}
	return ROLE_ACTIONS[role]?.has(action) ?? false;
}

/** Throws ShareError('FORBIDDEN') unless the member may perform `action`. */
export function assertShareAction(
	role: ShareRole,
	status: ShareMemberStatus,
	action: ShareAction
): void {
	if (!sharePermissions(role, status, action)) {
		throw new ShareError(
			'FORBIDDEN',
			`Action "${action}" is not permitted for role "${role}" with status "${status}".`
		);
	}
}

/** True when `role` permits sealing or authoring data mutations (`owner` or `editor`). */
export function canWriteShareRole(role: ShareRole | undefined): boolean {
	return role === 'owner' || role === 'editor';
}
