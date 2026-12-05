// @harness-uid u_yeb3uxxhzn
import type { VaultAddLoginActionsProps } from './VaultAddLoginActions.types';

export type VaultAddLoginDialogProps = VaultAddLoginActionsProps & {
	open: boolean;
	request: { summary: string; site: string; computer: string; timeLeft: string };
	onClose?: () => void;
};
