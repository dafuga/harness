// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';

export const VaultBackupDialog = {
	title: 'Export vault backup',
	subtitle: 'Atlas vault, encrypted to the recovery device you choose.',
	closeLabel: 'Close',
	variant: 'vault-backup-dialog',
	onClose: () => undefined
} satisfies PageHeaderProps;
