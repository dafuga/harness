import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
import type { ContainerBrowserViewProps } from './ContainerBrowserView.types';
import type { SecureBrowserStatus } from './SecureBrowser.types';
import type { VaultRequestView } from './VaultRequest.types';

export interface VaultRowInput {
	id?: string;
	agent?: string;
	task?: string;
	status?: string;
	time?: string;
	outcome?: string;
	kind?: 'review' | 'take' | 'card' | 'pass';
}

export interface VaultProjectedRow {
	key: string;
	agent: string;
	task: string;
	status: 'Pending on iPhone' | 'Approved' | 'Denied';
	time: string;
	outcome: string;
	kind: 'review' | 'take' | 'card' | 'pass';
	actionLabel: string;
}

export interface VaultSavedLogin {
	id: string;
	title: string;
	description: string;
	lastUsed?: string;
	enabled: boolean;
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
	recentDecisions?: readonly VaultRowInput[];
	pairingRows?: readonly unknown[];
	initialTab?: 'pending' | 'history';
	loading?: boolean;
	error?: string;
	now?: number;
	verifiedDevice?: boolean;
	activeRequest?: VaultRequestView | null;
	secretRequirement?: SecretRequirement | null;
	secretSaved?: SecretSavedSummary | null;
	secureBrowser?: VaultSecureBrowserInput | null;
	containerBrowser?: VaultContainerBrowserInput | null;
	onRetry?: () => void;
	onApprove?: (id: string) => void;
	onDeny?: (id: string) => void;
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
	onTakeOverBrowser?: () => void;
	onBrowserBack?: () => void;
	onBrowserForward?: () => void;
	onBrowserReload?: () => void;
	onRestartBrowser?: () => void;
	onToggleLogin?: (id: string, next: boolean) => void;
}

/** What the Vault page shows of a container browser; its actions follow the owner gate. */
export type VaultContainerBrowserInput = Pick<
	ContainerBrowserViewProps,
	'title' | 'subtitle' | 'state' | 'url' | 'canBack' | 'canForward'
>;
