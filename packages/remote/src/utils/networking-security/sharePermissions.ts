// @harness-uid u_hluxmpdzdm
import type {
	ShareAction,
	ShareMemberStatus,
	ShareRole
} from '../../models/networking-security/Share.types';

/** Numeric privilege rank for share roles: viewer (1) < editor (2) < owner (3). */
export function shareRoleRank(role: ShareRole): number {
	void role;
	throw new Error('Not implemented');
}

/** True when a member with `role` and `status` is permitted to perform `action`. */
export function sharePermissions(
	role: ShareRole,
	status: ShareMemberStatus,
	action: ShareAction
): boolean {
	void role;
	void status;
	void action;
	throw new Error('Not implemented');
}

/** Throws ShareError('FORBIDDEN') unless the member may perform `action`. */
export function assertShareAction(
	role: ShareRole,
	status: ShareMemberStatus,
	action: ShareAction
): void {
	void role;
	void status;
	void action;
	throw new Error('Not implemented');
}

/** True when `role` permits sealing or authoring data mutations (`owner` or `editor`). */
export function canWriteShareRole(role: ShareRole | undefined): boolean {
	void role;
	throw new Error('Not implemented');
}
