interface AnswerOption {
	label: string;
	effect?: string;
	recommended?: boolean;
}

type Confirmation = 'deploy' | 'money' | 'secret' | null;
type AnswerPayload = { itemId: string; confirmed?: true } & (
	| { option: number; text?: never }
	| { text: string; option?: never }
);
type AnswerResult =
	| { status: 'sent' | 'queued' }
	| { status: 'refused' | 'unconfirmed'; reason?: string }
	| void;

/** Props accepted by HubNeedsYouAnswerPage. */
export interface HubNeedsYouAnswerPageProps {
	ask?: {
		id?: string;
		itemId: string;
		agentId?: string;
		title: string;
		question: string;
		options: readonly AnswerOption[];
		confirm: Confirmation;
		createdAt?: string;
		updatedAt?: string;
		syncedAt?: string;
	} | null;
	sampleMode?: boolean;
	submitAnswer?: (payload: AnswerPayload) => Promise<AnswerResult> | AnswerResult;
}

/** The page owns selection and submission, including confirmation after a retry. */
export interface AskAnswerFormProps {
	question?: string;
	options?: readonly AnswerOption[];
	confirm?: Confirmation;
	selected?: number | null;
	disabled?: boolean;
	onSelect?: (index: number) => void;
	freeText?: string;
	onFreeTextChange?: (text: string) => void;
	focusFreeText?: boolean;
	phase?: 'idle' | 'confirming' | 'sending' | 'sent' | 'failed';
	onSubmit?: () => void;
	onConfirm?: () => void;
	onCancelConfirm?: () => void;
}
