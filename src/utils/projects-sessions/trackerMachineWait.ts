// @harness-uid u_4pgfvaopdt
import { z } from 'zod';
import type { TrackerItemValue } from './normalizeTrackerItemFields.types';
import type { TrackerMachineWait } from './trackerMachineWait.types';
import { trackerItemError } from './trackerItemError';

const host = z
	.string()
	.regex(/^[a-z0-9][a-z0-9.-]{0,127}$/)
	.refine((node) => node !== 'auto');
const commit = z.string().regex(/^[a-f0-9]{40}$/);
const request = z.uuid();
const scope = z.enum(['focused', 'release']);

export const trackerMachineWait = z.strictObject({
	owner: z.string().trim().min(1).max(120),
	launchHost: host,
	nextCheck: z.iso.datetime(),
	scope,
	prerequisites: z
		.array(
			z.discriminatedUnion('kind', [
				z.strictObject({ kind: z.literal('host-reachable'), host }),
				z.strictObject({ kind: z.literal('runner-headroom'), host }),
				z.strictObject({ kind: z.literal('check-receipt'), host, request, commit })
			])
		)
		.min(1)
		.max(8)
});

export const trackerCheckWaitReports = z
	.array(
		z.object({
			item: z.string().regex(/^[a-z0-9]{6,12}$/),
			request,
			commit,
			scope
		})
	)
	.max(500);

export function readTrackerMachineWait(raw: string): TrackerMachineWait | undefined {
	try {
		return trackerMachineWait.safeParse(JSON.parse(raw)).data;
	} catch {
		return undefined;
	}
}

export function parseTrackerMachineWait(input: TrackerItemValue): TrackerMachineWait {
	const result = trackerMachineWait.safeParse(input);
	if (result.success) return result.data;
	const path = result.error.issues[0]?.path.join('.');
	throw trackerItemError('invalid machine wait' + (path ? ` (${path})` : ''));
}

export function trackerMachineWaitReason(wait: TrackerMachineWait) {
	const targets = wait.prerequisites.map((condition) => {
		const { host, kind } = condition;
		if (kind === 'host-reachable') return `${host} reachability`;
		if (kind === 'runner-headroom') return `${host} runner headroom`;
		return `exact ${wait.scope} check ${condition.request} for ${condition.commit} on ${host}`;
	});
	return `Waiting for ${targets.join(' and ')}. ${wait.owner} owns the ${wait.scope} retry on ${wait.launchHost}. Next check by ${wait.nextCheck}.`;
}
