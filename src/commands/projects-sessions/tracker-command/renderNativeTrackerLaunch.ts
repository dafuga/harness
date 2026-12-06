// @harness-uid u_r7qgepnoax
import { formatNativeTrackerItem } from './formatNativeTrackerItem';
import type { NativeTrackerItem } from './nativeTrackerCli.types';

/** Print the run confirmation (or structured refusal) for `tracker launch`. */
export function renderNativeTrackerLaunch(
	data: Parameters<typeof renderLaunch>[0] & { launch_state?: string; error?: string },
	{ ok, json }: { ok: boolean; json: boolean },
	legacyRefusal: () => Promise<number>
) {
	if (ok) return renderLaunch(data, json);
	if (!data?.launch_state) return legacyRefusal();
	if (json) console.log(JSON.stringify(data, null, 2));
	else if (data.launch_state === 'refused') console.error(`Launch refused: ${data.error}`);
	else console.error(data.error);
	return 1;
}

function renderLaunch(
	data: NativeTrackerItem & {
		run?: { id: number; state: string; node: string };
		launch_started_at?: string;
	},
	json: boolean
) {
	const run = data?.run;
	if (!Number.isSafeInteger(run?.id) || !run?.state || !run.node) {
		console.error(
			'tracker: native launcher returned no run confirmation. Inspect the pending request with tracker show.'
		);
		return 1;
	}
	if (json) console.log(JSON.stringify(data, null, 2));
	else {
		const started = data.launch_started_at ? ` (started ${data.launch_started_at})` : '';
		console.log(
			`run #${run.id} ${run.state} on ${run.node}${started}: ${formatNativeTrackerItem(data)}`
		);
	}
	return 0;
}
