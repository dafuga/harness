import type { HubAdapter } from './hubAssemblyRuntime.types';
import type {
	HomeAskConfirm,
	HomeOpenAsk,
	NeedsAnswerFieldProps,
	NeedsAnswerProps,
	NeedsListProps,
	NeedsListTileProps,
	NeedsLiveAsk,
	NeedsLiveErrorCode,
	NeedsOtherTileProps
} from './needsLiveRuntime.types';
/** The signed-in Home snapshot both Needs-you views derive from. */
export const needsHomePath = '/api/hub-home';
/** The one canonical tracker-answer endpoint; the step descriptor must name it exactly. */
export const needsAnswerPath = '/api/hub-home/chat';
/** Trailing Other tile chrome, verbatim from the released HubHomeChoices UI. */
export const needsOtherTile: NeedsOtherTileProps = {
	kind: 'other',
	label: 'Other…',
	effect: 'Write a different answer.'
};
const confirmValues: readonly HomeAskConfirm[] = ['deploy', 'money', 'secret'];
/** Runtime failure with a stable code; messages carry codes/text only, never response data. */
export class NeedsLiveError extends Error {
	readonly code: NeedsLiveErrorCode;
	constructor(code: NeedsLiveErrorCode, message: string) {
		super(message);
		this.name = 'NeedsLiveError';
		this.code = code;
	}
}
function fail(code: NeedsLiveErrorCode, message: string): never {
	throw new NeedsLiveError(code, message);
}
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
type CheckedAsk = { ask: NeedsLiveAsk; title: string };
function parseOption(entry: unknown): NeedsLiveAsk['options'][number] {
	if (
		!isRecord(entry) ||
		typeof entry.label !== 'string' ||
		!entry.label.trim() ||
		entry.label.length > 2000
	)
		fail('INVALID_ASK', 'option label is blank or too long');
	if (entry.effect !== undefined && typeof entry.effect !== 'string')
		fail('INVALID_ASK', 'option effect must be text');
	if (!([undefined, true, false] as unknown[]).includes(entry.recommended))
		fail('INVALID_ASK', 'option recommended must be true when present');
	return {
		label: entry.label,
		effect: entry.effect ?? '',
		...(entry.recommended === true && { recommended: true as const })
	};
}
function parseOptions(value: unknown): NeedsLiveAsk['options'] {
	if (!Array.isArray(value) || value.length < 2 || value.length > 4)
		fail('INVALID_ASK', 'ask needs two to four options');
	const options = value.map(parseOption);
	if (options.filter((option) => option.recommended).length > 1)
		fail('INVALID_ASK', 'ask needs at most one recommended option');
	return options;
}
function parseConfirm(value: unknown): HomeAskConfirm | undefined {
	if (value === undefined) return undefined;
	if (typeof value === 'string' && (confirmValues as readonly string[]).includes(value))
		return value as HomeAskConfirm;
	return fail('INVALID_ASK', 'ask confirm must be deploy, money or secret');
}
function needText(record: Record<string, unknown>, key: string, label: string): string {
	const value = record[key];
	if (typeof value !== 'string' || !value.trim()) fail('INVALID_ASK', `ask needs ${label}`);
	return value;
}
/** Validate one released ask at the trust boundary; every field is copied verbatim. */
function checkedAsk(input: unknown): CheckedAsk {
	if (!isRecord(input)) fail('INVALID_ASK', 'ask must be an object');
	const itemId = needText(input, 'itemId', 'an item');
	const agentId = needText(input, 'agentId', 'an agent');
	const question = needText(input, 'question', 'a question');
	const confirm = parseConfirm(input.confirm);
	const title = typeof input.title === 'string' && input.title.trim() ? input.title : question;
	return {
		ask: {
			itemId,
			agentId,
			question,
			options: parseOptions(input.options),
			...(confirm && { confirm })
		},
		title
	};
}
/** The submission ask for one released snapshot ask, validated and verbatim. */
export function needsAskFromOpenAsk(ask: HomeOpenAsk): NeedsLiveAsk {
	return checkedAsk(ask).ask;
}
function tileOf(checked: CheckedAsk): NeedsListTileProps {
	const recommended = checked.ask.options.find((option) => option.recommended);
	return {
		itemId: checked.ask.itemId,
		agentId: checked.ask.agentId,
		title: checked.title,
		question: checked.ask.question,
		recommended: recommended ? { label: recommended.label, effect: recommended.effect } : null,
		...(checked.ask.confirm && { confirm: checked.ask.confirm })
	};
}
function answerPropsOf(checked: CheckedAsk): NeedsAnswerProps {
	const { ask, title } = checked;
	const numbered = ask.options.map((option, index) => ({
		kind: 'option' as const,
		number: index + 1,
		label: option.label,
		effect: option.effect,
		recommended: option.recommended === true
	}));
	const ordered = [
		...numbered.filter((row) => row.recommended),
		...numbered.filter((row) => !row.recommended)
	];
	return {
		itemId: ask.itemId,
		agentId: ask.agentId,
		title,
		question: ask.question,
		options: ordered,
		...(ask.confirm && { confirm: ask.confirm })
	};
}
/** Compact list tiles from released open asks: recommended choice only, no picks or forms. */
export function needsListProps(asks: readonly HomeOpenAsk[]): NeedsListProps {
	return { asks: asks.map((ask) => tileOf(checkedAsk(ask))) };
}
/** Answer props from one released open ask: every choice in display order. */
export function needsAnswerProps(ask: HomeOpenAsk): NeedsAnswerProps {
	return answerPropsOf(checkedAsk(ask));
}
/** Field bag for the answer page bindings (`title`/`question`/`options`/`confirm`); options end with the Other tile. */
export function needsAnswerFieldProps(props: NeedsAnswerProps): NeedsAnswerFieldProps {
	return {
		title: props.title,
		question: props.question,
		options: [...props.options, needsOtherTile],
		...(props.confirm && { confirm: props.confirm })
	};
}
function snapshotOf(payload: unknown): Record<string, unknown> {
	if (!isRecord(payload)) fail('INVALID_SNAPSHOT', 'home payload must be an object');
	if ('snapshot' in payload) {
		if (payload.granted !== true) fail('INVALID_SNAPSHOT', 'home snapshot was not granted');
		if (!isRecord(payload.snapshot)) fail('INVALID_SNAPSHOT', 'home snapshot is missing');
		return payload.snapshot;
	}
	return payload;
}
function agentChecked(agent: unknown): CheckedAsk | undefined {
	if (!isRecord(agent)) return undefined;
	const { itemId, question, id } = agent;
	if (typeof itemId !== 'string' || !itemId.trim()) return undefined;
	if (typeof question !== 'string' || !question.trim()) return undefined;
	if (typeof id !== 'string' || !id.trim()) return undefined;
	try {
		const parsed = checkedAsk({ ...agent, agentId: id, title: agent.task });
		const recommended = parsed.ask.options.filter((option) => option.recommended).length;
		return recommended === 1 ? parsed : undefined;
	} catch {
		return undefined;
	}
}
/** Older Macs omit `openAsks`; only agents carrying a structured ask count, mirroring agentOpenAsks. */
function agentAsks(agents: unknown): CheckedAsk[] {
	if (!Array.isArray(agents)) fail('INVALID_SNAPSHOT', 'home snapshot needs open asks or agents');
	return agents.flatMap((agent) => {
		const parsed = agentChecked(agent);
		return parsed ? [parsed] : [];
	});
}
function checksFromPayload(payload: unknown): CheckedAsk[] {
	const snapshot = snapshotOf(payload);
	if (snapshot.openAsks !== undefined) {
		if (!Array.isArray(snapshot.openAsks))
			fail('INVALID_SNAPSHOT', 'home open asks must be a list');
		return snapshot.openAsks.map((ask) => checkedAsk(ask));
	}
	return agentAsks(snapshot.agents);
}
/** List props from a live `GET /api/hub-home` payload (read result or raw snapshot). */
export function needsListPropsFromPayload(payload: unknown): NeedsListProps {
	return { asks: checksFromPayload(payload).map(tileOf) };
}
/** Answer props from a live payload; `itemId` omitted selects the first open ask. */
export function needsAnswerPropsFromPayload(payload: unknown, itemId?: string): NeedsAnswerProps {
	const checks = checksFromPayload(payload);
	const checked =
		itemId === undefined ? checks[0] : checks.find((entry) => entry.ask.itemId === itemId);
	if (!checked) fail('ASK_NOT_FOUND', 'no open ask matches the requested item');
	return answerPropsOf(checked);
}
async function requestHome(adapter: HubAdapter): Promise<unknown> {
	try {
		return await adapter.request({ method: 'GET', path: needsHomePath });
	} catch {
		return fail('ADAPTER_ERROR', `request GET ${needsHomePath} failed`);
	}
}
/** Load compact list props from the signed-in live Home snapshot. */
export async function loadNeedsListProps(adapter: HubAdapter): Promise<NeedsListProps> {
	return needsListPropsFromPayload(await requestHome(adapter));
}
/** Load answer props for one open ask from the signed-in live Home snapshot. */
export async function loadNeedsAnswerProps(
	adapter: HubAdapter,
	itemId?: string
): Promise<NeedsAnswerProps> {
	return needsAnswerPropsFromPayload(await requestHome(adapter), itemId);
}
