// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { vaultImportActions } from './actions';

export const VaultImportDialog = {
	title: 'Password import request',
	variant: 'vault-import',
	get actions() {
		return vaultImportActions;
	}
} satisfies PageHeaderProps;
