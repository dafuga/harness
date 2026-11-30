// @harness-uid u_cofmdkjfru
import { z } from 'zod';
import {
	deviceProviderInventory,
	deviceSignInList
} from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn';
import { getTrackerJson } from '../project-overview/trackerJsonRead';
import { TRACKER_GET_URLS } from '../project-overview/trackerReadTargets';
import type { HomeLiveOverview } from './homeLive.types';

const machine = z.object({
	node: z.string().max(128),
	signIns: deviceSignInList,
	inventory: deviceProviderInventory.optional().catch(undefined)
});

/** Only the on-demand Home reader joins Tracker's volatile approval prompts. */
export async function readHomeDeviceSignIns(fetcher: typeof fetch) {
	const raw = await getTrackerJson(fetcher, TRACKER_GET_URLS.deviceSignIns).catch(() => null);
	const list = z.array(z.unknown()).max(101).safeParse(raw).data ?? [];
	return new Map(
		list.flatMap((value) => {
			const parsed = machine.safeParse(value).data;
			return parsed ? [[parsed.node, parsed] as const] : [];
		})
	);
}

export function withHomeDeviceSignIns(
	overview: HomeLiveOverview,
	signIns: Awaited<ReturnType<typeof readHomeDeviceSignIns>>
): HomeLiveOverview {
	return {
		...overview,
		machines: overview.machines.map((machine) => {
			const pending = signIns.get(machine.name);
			if (!pending) return machine;
			return {
				...machine,
				...(pending.signIns.length && { signIns: pending.signIns }),
				...(pending.inventory?.length && { providerSignIns: pending.inventory })
			};
		})
	};
}
