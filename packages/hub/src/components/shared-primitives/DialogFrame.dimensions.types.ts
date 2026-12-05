// @harness-uid u_b3jli6cztw
/** The outer box of one frame variant; the frame reads it through its size custom properties. */
export type FrameBox = {
	width: string;
	height: string;
	border?: string;
	radius?: string;
};

/** The PageHeader variant that draws each frame's header. */
export type HeaderVariant =
	| 'panel'
	| 'docked'
	| 'agents-dialog'
	| 'dialog'
	| 'notification-settings'
	| 'takeover'
	| 'vault-approval'
	| 'plans-page'
	| 'plan-detail'
	| 'plans-dialog'
	| 'computer-detail'
	| 'new-project-dialog'
	| 'view-spec-dialog'
	| 'work-dialog'
	| 'vault-add-login'
	| 'vault-import'
	| 'account-menu-dialog';
