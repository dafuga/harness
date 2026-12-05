// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { newProjectActions } from './actions';

export const HubNewProjectDialog = {
	title: 'New project',
	variant: 'new-project-dialog',
	get actions() {
		return newProjectActions;
	}
} satisfies PageHeaderProps;
