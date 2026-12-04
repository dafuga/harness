import type { DialogFrameVariant } from './DialogFrame.types';

/** The outer box of one frame variant; the frame reads it through its size custom properties. */
export type FrameBox = {
	width: string;
	height: string;
	border: string;
	radius: string;
};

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
	}
};

/** The PageHeader variant that draws each frame's header. */
export type HeaderVariant =
	| 'panel'
	| 'docked'
	| 'agents-dialog'
	| 'dialog'
	| 'notification-settings'
	| 'takeover'
	| 'vault-approval';

const headerVariants: Record<DialogFrameVariant, HeaderVariant> = {
	'notification-settings': 'notification-settings',
	'vault-approval': 'vault-approval',
	hubNewReminderDialog: 'panel',
	takeover: 'takeover',
	hubBrowserViewerDialog: 'docked',
	newDeviceAccessDialog: 'panel',
	hubAgentsDialog: 'agents-dialog',
	hubInviteDialog: 'dialog'
};

/** The header variant for a frame; the default frame has the panel header. */
export const headerVariantOf = (variant: DialogFrameVariant | undefined): HeaderVariant =>
	variant ? headerVariants[variant] : 'panel';

/** Inline size custom properties for a variant with a fixed box; the default frame has none. */
export const frameStyle = (variant: DialogFrameVariant | undefined): string | undefined => {
	const box = variant ? frameBoxes[variant] : undefined;
	return box
		? `--frame-width: ${box.width}; --frame-height: ${box.height}; --frame-border: ${box.border}; --frame-radius: ${box.radius}`
		: undefined;
};
