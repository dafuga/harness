import { askIdentityKey, homeChatInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type { HomeChatInput, HomeChatReceipt } from './needsAnswerClient.types';
import type {
	AnswerIdStorage,
	NeedsAnswerApi,
	NeedsAnswerBuildDeps,
	NeedsAnswerRequest,
	NeedsAsk,
	NeedsOptionChoice
} from './needsAnswerClient.types';
import type { HubAdapter } from '$reports/built/runtime/hubAssemblyRuntime.types';
import { readHome } from '../../../components/projects-sessions/hubHomeClient';
import type { BrowserApi } from '../../../utils/browserApi';

/** The one canonical tracker-answer endpoint; the server policy owns every guard. */
export const needsAnswerPath = '/api/hub-home/chat';

const maxOptions = 4;
const maxOtherText = 2000;
const answerIdPrefix = 'harness:needs-answer-id:';
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function defaultStorage(): AnswerIdStorage | null {
	try {
		const candidate =
			(globalThis as { sessionStorage?: AnswerIdStorage; localStorage?: AnswerIdStorage })
				.sessionStorage ??
			(globalThis as { localStorage?: AnswerIdStorage }).localStorage;
		return candidate && typeof candidate.getItem === 'function' ? candidate : null;
	} catch {
		return null;
	}
}

type AnswerKeyInput = Pick<NeedsAsk, 'agentId' | 'itemId' | 'question'> &
	Partial<Pick<NeedsAsk, 'since' | 'options'>>;

function answerIdKey(ask: AnswerKeyInput): string {
	return `${answerIdPrefix}${askIdentityKey(ask)}`;
}

/**
 * Returns one stable UUID per open question (keyed by question identity, not just itemId),
 * persisted in browser storage so retries AND page reloads after an unclear timeout reuse the same id.
 */
export function stableAnswerId(
	ask: AnswerKeyInput,
	storage: AnswerIdStorage | null = defaultStorage()
): string {
	const key = answerIdKey(ask);
	if (storage) {
		try {
			const existing = storage.getItem(key);
			if (existing && uuidRe.test(existing)) return existing;
		} catch {
			// Fall back to generating a fresh UUID if storage is unavailable.
		}
	}
	const generated = crypto.randomUUID();
	if (storage) {
		try {
			storage.setItem(key, generated);
		} catch {
			// Ignore storage quota/privacy failures.
		}
	}
	return generated;
}

/** Clears the stored answerId for a question once delivery is settled so sessionStorage does not grow. */
export function clearAnswerId(
	ask: AnswerKeyInput,
	storage: AnswerIdStorage | null = defaultStorage()
): void {
	if (!storage) return;
	try {
		storage.removeItem(answerIdKey(ask));
	} catch {
		// Ignore storage failures.
	}
}

function invalid(message: string): never {
	throw new Error(`needs-answer: ${message}`);
}

/**
 * Mirrors the server snapshot rules for one released ask (2 to 4 labelled
 * choices, at most one recommended, no blank label). The server re-checks
 * everything against the published snapshot before queueing, so a mismatch
 * here is refused there as well; this check only stops a malformed ask from
 * being sent at all.
 */
export function checkedAsk(ask: NeedsAsk): NeedsAsk {
	if (!ask.itemId.trim() || !ask.agentId.trim() || !ask.question.trim())
		invalid('ask needs an item, an agent and a question');
	if (ask.options.length < 2 || ask.options.length > maxOptions)
		invalid('ask needs two to four options');
	const recommended = ask.options.filter((option) => option.recommended).length;
	if (recommended > 1) invalid('ask needs at most one recommended option');
	for (const option of ask.options) {
		if (!option.label.trim() || option.label.length > 2000) invalid('option label is blank');
	}
	return ask;
}

/** The option a list tile shows: the released recommended choice, when there is one. */
export function recommendedOption(ask: NeedsAsk): NeedsAsk['options'][number] | undefined {
	return checkedAsk(ask).options.find((option) => option.recommended);
}

/**
 * One tapped answer: the text is the option's own label, `option` its 1-based
 * number. A confirm ask (`--confirm deploy|money|secret`) refuses to build
 * until the caller reports the confirm step done, exactly as the server
 * refuses an unconfirmed tap.
 */
export function buildOptionAnswer(
	ask: NeedsAsk,
	choice: NeedsOptionChoice,
	deps: NeedsAnswerBuildDeps = {}
): HomeChatInput {
	const checked = checkedAsk(ask);
	const picked = checked.options[choice.option - 1];
	if (!picked) invalid(`option ${choice.option} is not part of this ask`);
	if (checked.confirm && choice.confirmed !== true)
		invalid(`this ${checked.confirm} ask needs the confirm step first`);
	return homeChatInput.parse({
		id: deps.newId?.() ?? stableAnswerId(checked, deps.storage),
		agentId: checked.agentId,
		itemId: checked.itemId,
		kind: 'answer',
		question: checked.question,
		text: picked.label.trim(),
		option: choice.option,
		...(choice.confirmed === true && { confirmed: true as const })
	});
}

/**
 * The free-text Other answer from the modal: trimmed, non-empty, no option
 * number. Pass `deps.confirmed: true` after the confirm step for confirm asks.
 */
export function buildOtherAnswer(
	ask: NeedsAsk,
	text: string,
	deps: NeedsAnswerBuildDeps = {}
): HomeChatInput {
	const checked = checkedAsk(ask);
	const answer = text.trim();
	if (!answer) invalid('other answer is empty');
	if (answer.length > maxOtherText) invalid('other answer is too long');
	return homeChatInput.parse({
		id: deps.newId?.() ?? stableAnswerId(checked, deps.storage),
		agentId: checked.agentId,
		itemId: checked.itemId,
		kind: 'answer',
		question: checked.question,
		text: answer,
		...(deps.confirmed === true && { confirmed: true as const })
	});
}

/**
 * Sends one built answer with the signed-in browser session (cookie provider;
 * no credential is added here). The body is re-parsed against the canonical
 * schema first, so a hand-made message cannot bypass the builders. The same
 * `id` may be retried safely: the server ignores a duplicate queue row.
 */
export async function sendNeedsAnswer(
	api: NeedsAnswerApi,
	input: HomeChatInput,
	options?: { ask?: AnswerKeyInput; storage?: AnswerIdStorage | null }
): Promise<HomeChatReceipt> {
	const parsed = homeChatInput.parse(input);
	const receipt = await api.send<HomeChatReceipt>('POST', needsAnswerPath, parsed);
	if (
		options?.ask &&
		(receipt?.status === 'queued' || receipt?.status === 'sent' || receipt?.status === 'refused')
	) {
		clearAnswerId(options.ask, options.storage);
	}
	return receipt;
}

/** Polls the receipt of one sent answer by its id. */
export async function readNeedsAnswerReceipt(
	api: NeedsAnswerApi,
	id: string
): Promise<HomeChatReceipt> {
	return api.get<HomeChatReceipt>(needsAnswerPath, { id });
}

function receiptId(path: string): string {
	const id = new URL(path, 'https://hub.invalid').searchParams.get('id');
	if (!id) invalid('receipt request needs an id');
	return id;
}

/**
 * The adapter this module hands to assembly wiring. Its `request` accepts
 * the answer `body` a step descriptor carries; the body is re-parsed against
 * the canonical schema here before anything is sent.
 */
export interface NeedsAnswerAdapter extends HubAdapter {
	request(request: NeedsAnswerRequest): Promise<unknown>;
}

/**
 * The assembly adapter for Needs-you: posts built answers to the canonical
 * endpoint, polls receipts, and reads the Home and tracker-overview
 * snapshots for tiles. Anything else fails closed instead of guessing.
 */
export function hubNeedsAnswerAdapter(api: BrowserApi): NeedsAnswerAdapter {
	return {
		async request({ method, path, body }: NeedsAnswerRequest) {
			const upper = method.toUpperCase();
			if (upper === 'POST' && path === needsAnswerPath)
				return sendNeedsAnswer(api, homeChatInput.parse(body));
			if (upper === 'GET' && path.startsWith(`${needsAnswerPath}?`))
				return readNeedsAnswerReceipt(api, receiptId(path));
			if (upper === 'GET' && path === '/api/hub-home') return readHome(api);
			if (upper === 'GET' && path === '/api/tracker-overview') return api.get(path);
			return invalid(`unsupported needs-answer request ${upper} ${path}`);
		}
	};
}
