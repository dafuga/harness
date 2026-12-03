// @harness-uid u_gvqtr5mdwv
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { cosReceiptReference } from '../tracker-native-runtime-service/trackerHostCos';
import { trackerCallbackSkipAlerts } from '../tracker-native-runtime-service/trackerHostWatchdogState';

export function trackerWatchdogResponse(
	request: Request,
	path: string,
	runtime: TrackerNativeRuntimeService
) {
	if (path === '/watchdog/dry-run') return trackerWatchdogDryRun(request, runtime);
	if (path === '/watchdog/ack') {
		const receipt = new URL(request.url).searchParams.get('receipt');
		return receipt && /^[a-f0-9]{24}$/.test(receipt) && runtime.watchdog?.acknowledge(receipt)
			? Response.json({ receipt, acknowledged: true })
			: Response.json({ error: 'unknown watchdog receipt' }, { status: 404 });
	}
	const alerts =
		runtime.watchdog?.alerts() ?? trackerCallbackSkipAlerts(runtime.store, runtime.now());
	return Response.json(
		path === '/needs-attention'
			? alerts
			: alerts.map((alert) => ({ ...alert, receipt: cosReceiptReference(alert) }))
	);
}

async function trackerWatchdogDryRun(request: Request, runtime: TrackerNativeRuntimeService) {
	const item = new URL(request.url).searchParams.get('item');
	const result = await runtime.watchdog?.inspect(item, request.signal);
	return Response.json(
		result ?? { computer: runtime.store.node, available: false, sessions: [], recovery: [] }
	);
}
