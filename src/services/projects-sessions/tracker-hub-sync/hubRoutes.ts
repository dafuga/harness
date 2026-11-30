// @harness-uid u_jkomno4o5u
import type {
	TrackerHubOperation,
	TrackerHubOptions,
	TrackerHubStore,
	TrackerWireValue,
	TrackerWireObject
} from '../TrackerHubSyncService.types';
import {
	trackerMachineRole,
	trackerMacRole
} from '../../../utils/projects-sessions/trackerMachineStatus';
import { trackerFleetNodes } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	currentDeviceSignIn,
	deviceSignInList
} from '../../../utils/projects-sessions/trackerDeviceSignIn';
import { trackerDeviceLoginPath } from '../tracker-native-runtime-service/requestTrackerDeviceLogin';
export { trackerDeviceLoginPath };
import { trackerHubResponse } from './hubHttp';
import { TrackerHubInputError } from './TrackerHubInputError';

export function receiveJournalPush(
	store: TrackerHubStore,
	body: string,
	review?: TrackerHubOptions['reviewIncomingAdds'],
	scopedNode?: string
): Response {
	const { node, ops } = parseBody(body);
	const operations = Array.isArray(ops) ? ops.map(parseOperation) : [];
	if (
		scopedNode &&
		(node !== scopedNode || operations.some((op) => !belongsToNode(op, scopedNode)))
	)
		return trackerHubResponse(403, { error: 'operation belongs to another node' });
	const applied = store.applyOps(operations);
	if (review) {
		const created = operations.filter(
			({ fields }) => typeof fields.created_at === 'string' && typeof fields.title === 'string'
		);
		review([...new Set(created.map(({ item_id }) => item_id))]);
	}
	return trackerHubResponse(200, { ok: true, applied, db_id: store.dbId, last: store.maxSeq() });
}

function belongsToNode({ node, op_id, hlc }: TrackerHubOperation, scopedNode: string): boolean {
	return (
		node === scopedNode && op_id === hlc && /^\d{15}-\d{6}-(.+)$/.exec(hlc)?.[1] === scopedNode
	);
}

export function grantDuePermission(
	options: TrackerHubOptions,
	body: string,
	peer: string,
	automatic = false
): Response {
	if (automatic) return trackerHubResponse(200, { allowed: options.permitAutomatic?.() === true });
	const { id, token } = parseBody(body);
	const allowed =
		typeof id === 'string' &&
		typeof token === 'string' &&
		options.permitDue?.(id, token, peer) === true;
	return trackerHubResponse(200, { allowed });
}

export function trackerDeviceLoginStart(options: TrackerHubOptions, body: string, peer: string) {
	if (
		!options.deviceLogin ||
		!options.nodeAuth?.has(peer) ||
		!trackerMacRole(trackerMachineRole(peer))
	)
		return trackerHubResponse(404, { error: 'not found' });
	return trackerHubResponse(200, { queued: options.deviceLogin.request(parseBody(body)) });
}

export function recordFleetTelemetry(
	options: TrackerHubOptions,
	body: string,
	peer: string
): Response {
	const { machines } = options;
	const runStore = options.runs?.();
	if (!machines && !runStore)
		return trackerHubResponse(404, { error: 'machine tracking disabled on the hub' });
	const { sample, runs } = parseBody(body);
	recordMachineSample(machines, sample, peer);
	if (runStore && Array.isArray(runs)) runStore.importRemote(peer, runs);
	const scoped = isRecord(sample) && sample.device_login_node === peer;
	const response = trackerHubResponse(200, {
		ok: true,
		machines: fleetSamples(options, peer, scoped),
		...fleetLoginOffers(options, peer, scoped),
		...(runStore && { run_history: runStore.historyRowsFor(peer) })
	});
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}

function fleetSamples(options: TrackerHubOptions, peer: string, scoped: boolean) {
	const mayRead = scoped && trackerMacRole(trackerMachineRole(peer));
	const now = options.now?.() ?? Date.now();
	return (options.machines?.latestSamples() ?? []).map((sample) =>
		displayMachineSample(sample, mayRead, now)
	);
}

function fleetLoginOffers(options: TrackerHubOptions, peer: string, scoped: boolean) {
	return scoped && options.nodeAuth?.has(peer) && options.deviceLogin
		? { device_login_requests: options.deviceLogin.offers(peer) }
		: {};
}

function recordMachineSample(
	machines: TrackerHubOptions['machines'],
	sample: TrackerWireValue | undefined,
	peer: string
): void {
	if (!sample) return;
	if (!isRecord(sample)) throw new TrackerHubInputError(400, 'malformed machine sample');
	const { device_login_node, device_sign_ins, device_providers, ...report } = sample;
	const scoped = device_login_node === peer && trackerFleetNodes.includes(peer);
	machines?.record({
		...report,
		node: peer,
		...(scoped && { device_sign_ins, device_providers })
	});
}

function displayMachineSample(value: unknown, mayRead: boolean, now: number) {
	if (!isRecord(value)) return value;
	const { device_sign_ins, device_providers, ...sample } = value;
	if (!mayRead) return sample;
	const signIns = deviceSignInList.safeParse(device_sign_ins).data;
	const current = signIns?.flatMap((entry) => currentDeviceSignIn(entry, now) ?? []);
	return { ...sample, device_providers, ...(current?.length && { device_sign_ins: current }) };
}

export function parseBody(body: string): TrackerWireObject {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		throw new TrackerHubInputError(400, 'invalid JSON body');
	}
	if (!isRecord(parsed)) throw new TrackerHubInputError(400, 'expected a JSON object');
	return parsed as TrackerWireObject;
}

function parseOperation(operation: unknown): TrackerHubOperation {
	if (
		!isRecord(operation) ||
		typeof operation.op_id !== 'string' ||
		typeof operation.item_id !== 'string' ||
		typeof operation.hlc !== 'string' ||
		typeof operation.node !== 'string'
	) {
		throw new TrackerHubInputError(400, 'malformed op');
	}
	if (!isRecord(operation.fields)) throw new TrackerHubInputError(400, 'malformed op fields');
	if (operation.actor != null && typeof operation.actor !== 'string') {
		throw new TrackerHubInputError(400, 'malformed op actor');
	}
	return operation as unknown as TrackerHubOperation;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
