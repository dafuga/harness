// @harness-uid u_3usn2uwlpw
import { z } from 'zod';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	formatHubMessageNote,
	hubMessageId
} from '../../../utils/projects-sessions/hubSessionMessages';
import type { DeviceSignInPrompt } from '../../../utils/projects-sessions/trackerDeviceSignIn.types';
import {
	deviceLoginIntent,
	deviceSignInLabels,
	deviceSignInPrompt,
	deviceSignInProvider
} from '../../../utils/projects-sessions/trackerDeviceSignIn';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { readItemBody } from '../tracker-local-api-service/trackerLocalItemMutation';
import { readFleetDeviceSignIns } from '../tracker-native-runtime-service/trackerDeviceSignInRegistry';

const path = '/device-sign-ins';
const noStore = { 'Cache-Control': 'private, no-store' };
const completion = z.strictObject({ provider: deviceSignInProvider, id: z.uuid() });

/** Local registration and completion; reports consume the separate read-only fleet view. */
export function trackerDeviceSignInRoute(
	request: Request,
	route: string,
	runtime: TrackerNativeRuntimeService
) {
	if (route === path && request.method === 'GET') {
		const node = runtime.store.node;
		const fleet = readFleetDeviceSignIns(runtime.fleetSamples?.() ?? [], runtime.now());
		return Response.json(
			[
				...fleet.filter((entry) => entry.node !== node),
				{
					node,
					signIns: runtime.deviceSignIns.list(),
					inventory: runtime.deviceSignIns.inventory()
				}
			],
			{ headers: noStore }
		);
	}
	if (!route.startsWith(path + '/') || request.method !== 'POST') return undefined;
	if (route === path + '/start') return startDeviceLogin(request, runtime);
	return writeDeviceSignIn(request, route, runtime);
}

async function writeDeviceSignIn(
	request: Request,
	route: string,
	runtime: TrackerNativeRuntimeService
) {
	const body = await readItemBody(request, 2048).catch(() => null);
	const registry = runtime.deviceSignIns;
	if (route === path + '/register') {
		const prompt = deviceSignInPrompt.safeParse(body).data;
		const id = prompt && registerSignIn(prompt, runtime);
		if (id) return Response.json({ id }, { status: 201, headers: noStore });
	}
	if (route === path + '/verify') {
		const value = completion.safeParse(body).data;
		if (value && registry.approve(value.provider, value.id))
			return Response.json({ ok: true }, { headers: noStore });
	}
	return Response.json(
		{ error: 'Invalid, stale or expired device sign-in' },
		{ status: 400, headers: noStore }
	);
}

async function startDeviceLogin(request: Request, runtime: TrackerNativeRuntimeService) {
	const body = await readItemBody(request, 2048).catch(() => null);
	const intent = deviceLoginIntent.safeParse(body).data;
	const queued = Boolean(intent && (await runtime.deviceLogin.fromLocal(intent, request.signal)));
	return Response.json({ queued }, { headers: noStore });
}

function registerSignIn(prompt: DeviceSignInPrompt, runtime: TrackerNativeRuntimeService) {
	const { store, deviceSignIns, now } = runtime;
	if (!prompt.itemId) return deviceSignIns.register(prompt);
	const items = new TrackerItemReadRepository(store.database, now);
	try {
		const itemId = items.resolve(prompt.itemId).id;
		const runs = new TrackerRunReadRepository(store.database, store.node)
			.activeLocal()
			.filter((run) => run.item_id === itemId && run.state === 'running');
		const runId = runs.length === 1 ? runs[0].id : undefined;
		const text = deviceSignInLabels[prompt.provider] + ' sign-in confirmed on ' + store.node + '.';
		return deviceSignIns.register({ ...prompt, itemId }, (attempt) => {
			const event = hubMessageId(itemId, attempt);
			const note =
				event && runId
					? formatHubMessageNote(event, { kind: 'run', node: store.node, runId }, text)
					: text;
			store.appendLocal({ itemId, fields: { 'note+': note }, actor: 'Tracker' });
		});
	} catch {
		return null;
	}
}
