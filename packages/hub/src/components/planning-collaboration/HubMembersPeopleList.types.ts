// @harness-uid u_lynrll6zpt
export type MemberView = {
	name: string;
	detail: string;
	role: string;
	status?: string;
	invite?: { status: 'pending'; invitedAt: string };
};
