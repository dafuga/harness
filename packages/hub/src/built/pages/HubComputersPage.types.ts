import type { ComputerCard, ComputerModeAction } from '../../lib/factories/ComputersFactory.types';

export interface HubComputersPageProps {
	computers?: readonly ComputerCard[];
	loading?: boolean;
	errorMessage?: string | null;
	errorCode?: string | null;
	pendingComputerId?: string | null;
	pendingAction?: ComputerModeAction | null;
	summary?: string | null;
	lastUpdatedLabel?: string | null;
	readOnly?: boolean;
	onRefresh?: () => void;
	onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
}
