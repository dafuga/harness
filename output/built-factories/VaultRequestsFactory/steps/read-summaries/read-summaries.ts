// adapter.vaultrequestsfactory-read-summaries (adapter): Require an authorized request list and project only approved redacted display fields (agent, task, status, time, outcome); never emit credentials, request bodies, or secret values.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function redactLabel(raw: string): string {
	return raw
		.replace(/Bearer\s+\S+/gi, '[redacted]')
		.replace(/(?:sk|pk|ghp|gho|xox[baprs]|AKIA)[A-Za-z0-9_-]{8,}/g, '[redacted]')
		.replace(/(?:password|secret|token|cvv|pin|key)\s*[:=]\s*\S+/gi, '[redacted]')
		.replace(/\b\d{12,19}\b/g, '[redacted]')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
}

type NormalizedStatus = 'Pending on iPhone' | 'Approved' | 'Denied';

function normalizeStatus(raw: unknown): NormalizedStatus {
	const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
	if (value === 'approved') return 'Approved';
	if (value === 'denied' || value === 'rejected') return 'Denied';
	return 'Pending on iPhone';
}

function normalizeOutcome(raw: unknown, status: NormalizedStatus): string {
	if (status === 'Pending on iPhone') return '';
	const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
	if (value === 'approved' || value === 'approved on iphone') return 'Approved on iPhone';
	if (value === 'denied' || value === 'denied on iphone') return 'Denied on iPhone';
	if (value === 'expired') return 'Expired';
	if (value === 'cancelled' || value === 'canceled') return 'Cancelled';
	return status === 'Approved' ? 'Approved on iPhone' : 'Denied on iPhone';
}

function resolveTimeFormatter(rawTimeZone: unknown): Intl.DateTimeFormat {
	const candidate = typeof rawTimeZone === 'string' && rawTimeZone.trim() ? rawTimeZone.trim() : 'UTC';
	try {
		return new Intl.DateTimeFormat('en-GB', {
			dateStyle: 'short',
			timeStyle: 'short',
			timeZone: candidate
		});
	} catch {
		return new Intl.DateTimeFormat('en-GB', {
			dateStyle: 'short',
			timeStyle: 'short',
			timeZone: 'UTC'
		});
	}
}

function formatSummaryTime(raw: unknown, formatter: Intl.DateTimeFormat): string {
	if (typeof raw === 'number' && Number.isFinite(raw)) {
		return formatter.format(new Date(raw));
	}
	if (typeof raw === 'string' && raw.trim()) {
		const trimmed = raw.trim();
		const parsed = Date.parse(trimmed);
		if (Number.isFinite(parsed)) {
			return formatter.format(new Date(parsed));
		}
		return redactLabel(trimmed);
	}
	return '';
}

interface RedactedRequestSummary {
	agent: string;
	task: string;
	status: NormalizedStatus;
	time: string;
	outcome: string;
}

export async function executeReadSummaries(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (!Array.isArray(input.rawRequests)) {
		throw codedError('rawRequests must be an array', 'INVALID_INPUT');
	}
	if (input.authorized !== true) {
		throw codedError('viewer is not authorized to read Vault summaries', 'UNAUTHORIZED');
	}

	const formatter = resolveTimeFormatter(input.timeZone);
	const requests: RedactedRequestSummary[] = [];

	for (const item of input.rawRequests) {
		const row = asRecord(item);
		if (!row) continue;
		const agent = typeof row.agent === 'string' ? redactLabel(row.agent) : '';
		const task = typeof row.task === 'string' ? redactLabel(row.task) : '';
		const status = normalizeStatus(row.status);
		const time = formatSummaryTime(row.time ?? row.timestamp ?? row.createdAt, formatter);
		const outcome = normalizeOutcome(row.outcome, status);
		requests.push({ agent, task, status, time, outcome });
	}

	return {
		requests,
		agent: requests[0]?.agent ?? '',
		task: requests[0]?.task ?? '',
		status: requests[0]?.status ?? '',
		time: requests[0]?.time ?? '',
		outcome: requests[0]?.outcome ?? ''
	};
}
