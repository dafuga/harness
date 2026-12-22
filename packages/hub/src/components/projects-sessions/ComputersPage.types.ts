import type { ComputerCard, ComputerModeAction } from '../../lib/factories/ComputersFactory.types';

export interface ComputersPageProps {
	computers?: readonly ComputerCard[];
	loading?: boolean;
	errorMessage?: string | null;
	pendingComputerId?: string | null;
	pendingAction?: ComputerModeAction | null;
	summary?: string | null;
	lastUpdatedLabel?: string | null;
	readOnly?: boolean;
	onRefresh?: () => void;
	onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
}

export interface ComputerModeButtonsProps {
	card: ComputerCard;
	pendingComputerId: string | null;
	pendingAction: ComputerModeAction | null;
	onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
}

export interface ComputerDetailPanelProps extends ComputerModeButtonsProps {
	controllable: boolean;
	onClose: () => void;
}

export interface ComputerSummaryCardProps extends ComputerModeButtonsProps {
	selected: boolean;
	controllable: boolean;
	onSelect: (id: string | null) => void;
}

export interface ComputerRunRow {
	key: string;
	title: string;
	sub: string;
	end?: string;
	lead: 'agents' | 'okc';
}
