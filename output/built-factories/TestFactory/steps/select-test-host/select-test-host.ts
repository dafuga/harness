type Candidate = {
	node: string;
	status: string;
	fits: boolean;
	allowed: boolean;
	freeSlots: number;
	rootless?: boolean;
	primaryApproved?: boolean;
};
const webOrder = ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp'];
function invalid(): never {
	throw Object.assign(new Error('Invalid placement request'), {
		code: 'PLACEMENT_REQUEST_INVALID'
	});
}
function valid(row: Candidate) {
	return (
		row &&
		webOrder.includes(row.node) &&
		['ok', 'busy', 'overloaded', 'offline'].includes(row.status) &&
		typeof row.allowed === 'boolean' &&
		typeof row.fits === 'boolean' &&
		Number.isSafeInteger(row.freeSlots) &&
		row.freeSlots >= 0 &&
		[row.rootless, row.primaryApproved].every(
			(value) => value === undefined || typeof value === 'boolean'
		)
	);
}
function supports(runtime: string, row: Candidate) {
	if (runtime === 'contract') return true;
	if (runtime === 'macos-vm') return row.node === 'harbor-mbp-2';
	if (row.node === 'daniel-primary-mbp') return row.primaryApproved === true;
	if (runtime === 'container' && row.node === 'dcnuc3') return row.rootless === true;
	return true;
}
function validatePlacement(input: Record<string, unknown>) {
	const req = input?.placementRequest as Record<string, unknown>;
	if (!req || typeof req.partKey !== 'string' || !req.partKey.trim()) invalid();
	const { kind, runtime, partKey, candidates } = req;
	if (typeof kind !== 'string' || !['module', 'page', 'factory', 'component'].includes(kind))
		invalid();
	if (
		typeof runtime !== 'string' ||
		!['container', 'web-review', 'contract', 'macos-vm'].includes(runtime)
	)
		invalid();
	if (!Array.isArray(candidates) || candidates.length > 3) invalid();
	const seen = new Set<string>();
	for (const row of candidates) {
		if (!valid(row) || seen.has(row.node)) invalid();
		seen.add(row.node);
	}
	return { runtime, partKey, candidates, seen };
}
export function executeSelectTestHost(input: Record<string, unknown>) {
	const { runtime, partKey, candidates, seen } = validatePlacement(input);
	const web = runtime === 'container' || runtime === 'web-review';
	const ordered: Candidate[] = web
		? [...candidates].sort((a, b) => webOrder.indexOf(a.node) - webOrder.indexOf(b.node))
		: candidates;
	const selected = ordered.find(
		(row) =>
			row.allowed &&
			row.fits &&
			row.status === 'ok' &&
			row.freeSlots > 0 &&
			supports(runtime, row) &&
			(!web || row.node !== 'daniel-primary-mbp' || seen.size === 3)
	);
	const host = selected?.node ?? null;
	return {
		placementDecision: {
			host,
			partKey,
			usedFallback: host !== null && host !== (web ? 'dcnuc3' : ordered[0]?.node),
			reason: host ? 'Selected ' + host + ' for ' + partKey : 'No eligible host for ' + partKey
		}
	};
}
