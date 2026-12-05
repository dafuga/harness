// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { viewerActions } from './actions';

export const HubBrowserViewerDialog = {
	title: 'Browser viewer',
	variant: 'docked',
	get actions() {
		return viewerActions;
	}
} satisfies PageHeaderProps;
