// @harness-uid u_xevliqq4gj
import { surfaceAnswerers } from './canaryAsk';
import type { CanaryOptions, CanarySurface } from './canary.types';

const maxAgeMs = 15 * 60_000;
const installedBuildPattern = /^(?:\d+(?:\.\d+)*(?:\/\d+)?|[0-9a-f]{7,64})$/i;

function fields(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function installedBuild(value: unknown): string | undefined {
	return typeof value === 'string' && installedBuildPattern.test(value) ? value : undefined;
}

/** Check the coordinator's observations for this installed client just before its ask. */
export async function checkNativeReadiness(options: CanaryOptions, surface: CanarySurface) {
	let receipt: Record<string, unknown>;
	try {
		receipt = fields(await options.nativeReadiness?.());
	} catch {
		return { ready: false, detail: 'native readiness receipt could not be read' };
	}
	if (receipt.release !== options.release) {
		return {
			ready: false,
			detail:
				'no receipt for this release: installed build, approved session, receive and answer hops unverified'
		};
	}
	const observed = fields(receipt[surface]);
	const at = typeof observed.observedAt === 'string' ? Date.parse(observed.observedAt) : NaN;
	const age = options.clock.now() - at;
	const fresh = age >= 0 && age <= maxAgeMs;
	const build = installedBuild(observed.installedBuild);
	const production = fresh && observed.route === 'production';
	const approved = production && observed.session === 'google-approved';
	const receives = production && observed.receive === 'fresh-inbox';
	const answer = await answerReadiness(options, surface, production ? observed : {});
	const hops = [
		build ? `installed build ${build}` : 'installed build unverified',
		approved ? 'approved Google session observed' : 'approved Google session unverified',
		receives ? 'production Tracker receive observed' : 'production Tracker receive hop unverified',
		answer.detail
	];
	const detail = [
		fresh ? `observed ${new Date(at).toISOString()}` : 'no fresh observation',
		...hops
	];
	return {
		ready: Boolean(build) && approved && receives && answer.ready,
		detail: detail.join(', ')
	};
}

async function answerReadiness(
	options: CanaryOptions,
	surface: CanarySurface,
	observed: Record<string, unknown>
) {
	if (observed.write === 'missing-grant')
		return { ready: false, detail: 'production Tracker write grant missing' };
	if (observed.write === 'answer-available')
		return { ready: true, detail: 'production Tracker answer eligibility observed in app' };
	if (observed.write === 'device-acknowledged') {
		const id = observed.answerItem;
		if (typeof id === 'string' && /^[a-z0-9]{5,10}$/.test(id)) {
			const confirmed = await recentDeviceAnswer(options, surface, id);
			if (confirmed)
				return {
					ready: true,
					detail: `production Tracker recorded the device acknowledgment on item ${id}`
				};
		}
	}
	return { ready: false, detail: 'production Tracker answer hop unverified' };
}

async function recentDeviceAnswer(options: CanaryOptions, surface: CanarySurface, id: string) {
	try {
		const item = await options.tracker(['show', id]);
		const age = options.clock.now() - Date.parse(item.answered_at ?? '');
		return (
			item.id === id &&
			age >= 0 &&
			age <= maxAgeMs &&
			item.answered_by === surfaceAnswerers[surface] &&
			Number(item.answer_option) > 0 &&
			Boolean(item.answer)
		);
	} catch {
		return false;
	}
}
