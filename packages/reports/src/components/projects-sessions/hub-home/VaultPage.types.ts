import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
import type { SecureBrowserStatus } from './SecureBrowser.types';
import type { VaultRequestView } from './VaultRequest.types';

export type VaultTab = 'requests' | 'saved' | 'history';

export interface VaultRowInput {
	id?: string;
	title?: string;
	site?: string;
	agent?: string;
	task?: string;
	computer?: string;
	status?: string;
	time?: string;
	day?: string;
	outcome?: string;
	kind?: 'review' | 'take' | 'card' | 'pass';
}

export interface VaultProjectedRow {
	key: string;
	title: string;
	site: string;
	agent: string;
	task: string;
	computer: string;
	status: 'Pending on iPhone' | 'Approved' | 'Refused' | 'No answer';
	time: string;
	day: string;
	outcome: string;
	kind: 'review' | 'take' | 'card' | 'pass';
	actionLabel: string;
}

export interface VaultSavedLogin {
	id: string;
	title: string;
	site?: string;
	description: string;
	lastUsed?: string;
	enabled: boolean;
}

export interface VaultSavedCard {
	id: string;
	label: string;
	last4: string;
	usedFirst?: boolean;
}

export interface VaultHistoryGroup {
	day: string;
	rows: readonly VaultProjectedRow[];
}

export interface VaultSecureBrowserInput {
	site?: string;
	timeLeft?: number | string;
	status?: SecureBrowserStatus | string;
	computerLabel?: string;
	taskTitle?: string;
	error?: string;
	busy?: boolean;
}

export interface VaultPageProps {
	pending?: number;
	open?: () => void;
	paired?: boolean;
	authorized?: boolean;
	requests?: readonly VaultRowInput[];
	savedLogins?: readonly VaultSavedLogin[];
	savedCards?: readonly VaultSavedCard[];
	recentDecisions?: readonly VaultRowInput[];
	pairingRows?: readonly unknown[];
	initialTab?: VaultTab | 'pending';
	initialSelectedKey?: string | null;
	loading?: boolean;
	error?: string;
	now?: number;
	verifiedDevice?: boolean;
	activeRequest?: VaultRequestView | null;
	secretRequirement?: SecretRequirement | null;
	secretSaved?: SecretSavedSummary | null;
	secureBrowser?: VaultSecureBrowserInput | null;
	onRetry?: () => void;
	onApprove?: (id: string) => void;
	onDeny?: (id: string) => void;
	onRefuseRequest?: (id: string) => void;
	onDecision?: (intent: {
		action: 'approve' | 'deny';
		id: string;
		code: string;
		expiresAt: number;
	}) => void;
	onTakeOver?: (id: string) => void;
	onSaveSecret?: (submission: {
		id?: string;
		kind: SecretKind;
		label: string;
		site?: string;
		value: string;
	}) => void | Promise<void>;
	onScanCard?: () => void;
	onHandBack?: () => void;
	onStopBrowser?: () => void;
	onToggleLogin?: (id: string, next: boolean) => void;
	onAddLogin?: () => void;
	onAddCard?: () => void;
}
