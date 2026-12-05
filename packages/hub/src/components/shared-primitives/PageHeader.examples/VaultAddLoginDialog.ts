// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { addLoginActions } from './actions';

export const VaultAddLoginDialog = {
	title: 'Add login',
	variant: 'vault-add-login',
	get actions() {
		return addLoginActions;
	}
} satisfies PageHeaderProps;
