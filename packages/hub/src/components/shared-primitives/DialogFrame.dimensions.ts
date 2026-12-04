import type { DialogFrameVariant } from './DialogFrame.types';

/** The outer box of one frame variant; the frame reads it through its size custom properties. */
export type FrameBox = {
	width: string;
	height: string;
	border?: string;
	radius?: string;
};

/** The approved one-pixel token border for frames drawn in full. */
const lineBorder = 'var(--hx-border-thin) solid var(--hx-color-surface-card-line)';

export const frameBoxes: Partial<Record<DialogFrameVariant, FrameBox>> = {
	'vault-approval': {
		width: '680px',
		height: '938px',
		border: 'var(--hx-border-thin) solid var(--hx-color-info-line)',
		radius: 'var(--hx-radius-xlarge)'
	},
	takeover: {
		width: '560px',
		height: '340px',
		border: 'var(--hx-border-thin) solid var(--hx-color-border)',
		radius: 'var(--hx-radius-xlarge)'
	},
	hubNewReminderDialog: {
		width: '480px',
		height: '410px',
		border: '1px solid var(--hx-color-surface-card-line)',
		radius: 'var(--hx-radius-large)'
	},
	newDeviceAccessDialog: {
		width: '600px',
		height: '443px',
		border: '1px solid var(--hx-color-option-line)',
		radius: '14px'
	},
	hubAgentsDialog: {
		width: '1120px',
		height: '832px',
		border: '1px solid var(--hx-color-surface-card-line)',
		radius: '16px'
	},
	hubInviteDialog: {
		width: '520px',
		height: '476px',
		border: '1px solid var(--hx-color-surface-card-line)',
		radius: '14px'
	},
	hubTaskDetailPage: { width: '519px', height: '900px' },
	hubScheduledPage: { width: '880px', height: '799px', border: lineBorder, radius: '16px' },
	hubPlansPage: { width: '880px', height: '807px', border: lineBorder, radius: '14px' },
	hubPlanDetailDialog: { width: '680px', height: '436px', border: lineBorder, radius: '12px' },
	hubPlansDialog: { width: '1240px', height: '629px', border: lineBorder, radius: '16px' }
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
	| 'plan-detail';

const headerVariants: Record<DialogFrameVariant, HeaderVariant> = {
	'notification-settings': 'notification-settings',
	'vault-approval': 'vault-approval',
	hubNewReminderDialog: 'panel',
	takeover: 'takeover',
	hubBrowserViewerDialog: 'docked',
	newDeviceAccessDialog: 'panel',
	hubAgentsDialog: 'agents-dialog',
	hubInviteDialog: 'dialog',
	hubTaskDetailPage: 'panel',
	hubScheduledPage: 'panel',
	hubPlansPage: 'plans-page',
	hubPlanDetailDialog: 'plan-detail',
	hubPlansDialog: 'plans-page'
};

/** The header variant for a frame; the default frame has the panel header. */
export const headerVariantOf = (variant: DialogFrameVariant | undefined): HeaderVariant =>
	variant ? headerVariants[variant] : 'panel';

/** Headers that draw their own close control when the frame gives no actions of its own. */
export const ownActions: HeaderVariant[] = ['agents-dialog', 'plans-page'];

const titleInBody = new Set<DialogFrameVariant>([
	'hubNewReminderDialog',
	'newDeviceAccessDialog',
	'hubTaskDetailPage',
	'hubScheduledPage'
]);

/** Whether the frame's body owns its title, so the frame draws no header unless given one. */
export const ownsTitle = (variant: DialogFrameVariant | undefined): boolean =>
	variant !== undefined && titleInBody.has(variant);

/** Inline size custom properties for a variant with a fixed box; the default frame has none. */
export const frameStyle = (variant: DialogFrameVariant | undefined): string | undefined => {
	const box = variant ? frameBoxes[variant] : undefined;
	if (!box) return undefined;
	const props = {
		'--frame-width': box.width,
		'--frame-height': box.height,
		'--frame-border': box.border,
		'--frame-radius': box.radius
	};
	return Object.entries(props)
		.filter(([, value]) => value !== undefined)
		.map(([name, value]) => `${name}: ${value}`)
		.join('; ');
};

/** The default frame's example: the Scheduled tasks header. */
export const example = {
	title: 'Scheduled tasks',
	summary: '6 upcoming · 5 routines',
	scheduleLabel: 'Schedule',
	closeLabel: 'Close'
};

/** Data-only fixtures; the component exports them alongside the PageHeader-backed examples. */
export const fixtures = {
	HubNotificationSettingsDialog: {
		title: 'Notifications',
		variant: 'notification-settings' as const
	},
	VaultRequestReviewDialog: {
		title: 'Review request',
		closeLabel: 'Close',
		variant: 'vault-approval' as const
	},
	HubNewReminderDialog: { title: '', variant: 'hubNewReminderDialog' as const },
	PrivateTakeoverDialog: {
		title: 'The agent needs you to enter a password',
		variant: 'takeover' as const
	},
	NewDeviceAccessDialog: { title: '', variant: 'newDeviceAccessDialog' as const },
	HubTaskDetailPage: { title: '', variant: 'hubTaskDetailPage' as const },
	HubScheduledPage: { title: '', variant: 'hubScheduledPage' as const }
};
