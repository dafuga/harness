import { TrackerHubInputError } from './TrackerHubInputError';
import { parseBody } from './hubRoutes';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const actions = [
	'wait',
	'renew',
	'release',
	'inspect',
	'authorize',
	'lookup-receipt',
	'record-receipt'
];
const claimKeys = ['repo', 'id', 'token', 'attempt', 'project', 'areas', 'inferred', 'mode'];
const landingKeys = [
	'repo',
	'ticket',
	'id',
	'pr',
	'action',
	'head',
	'base',
	'tree',
	'mode',
	'checkCount',
	'requestId'
];

function invalid(): never {
	throw new TrackerHubInputError(400, 'invalid Tracker coordination request');
}

function read(body: string, keys: string[]) {
	const input = parseBody(body);
	if (Object.keys(input).some((key) => !keys.includes(key))) invalid();
	return input;
}

function field(value: unknown, max: number, pattern?: RegExp) {
	if (typeof value !== 'string' || !value.length || value.length > max) invalid();
	if (pattern && !pattern.test(value)) invalid();
	return value;
}

function repository(value: unknown) {
	return field(value, 200, /^[\w.-]+\/[\w.-]+$/).toLowerCase();
}

function positive(value: unknown) {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid();
	return value;
}

function paths(value: unknown) {
	if (!Array.isArray(value)) invalid();
	return value.map((entry: unknown) => {
		const area = field(entry, 1024);
		if (area === '.') return area;
		if (
			/[\\\p{Cc}]/u.test(area) ||
			area.split('/').some((part) => !part || part === '.' || part === '..')
		)
			invalid();
		return area;
	});
}

export function readClaim(body: string, node: string) {
	const {
		repo,
		id,
		token,
		attempt = 1,
		project,
		areas,
		inferred = [],
		mode
	} = read(body, claimKeys);
	if (mode !== undefined && mode !== 'replace' && mode !== 'release') invalid();
	if (project !== undefined) field(project, 200);
	return {
		repo: repository(repo),
		id: field(id, 80),
		token: field(token, 256),
		node,
		attempt: positive(attempt),
		areas: paths(areas),
		inferred: paths(inferred),
		mode
	};
}

function sha(value: unknown) {
	return value === undefined ? undefined : field(value, 40, /^[a-f0-9]{40}$/);
}

function checkFields({ mode, checkCount, requestId }: Record<string, unknown>) {
	if (mode !== undefined && mode !== 'focused' && mode !== 'release') invalid();
	if (requestId !== undefined && (typeof requestId !== 'string' || requestId.length > 120))
		invalid();
	return {
		mode,
		checkCount: checkCount === undefined ? undefined : positive(checkCount),
		requestId
	};
}

export function readLanding(body: string, node: string) {
	const input = read(body, landingKeys);
	const action = field(input.action, 20);
	if (!actions.includes(action)) invalid();
	const id = input.id === undefined ? undefined : field(input.id, 80, /^[a-z0-9-]+$/i);
	const pr = input.pr === undefined ? undefined : positive(input.pr);
	if (!action.endsWith('-receipt') && (!id || !pr)) invalid();
	return {
		...checkFields(input),
		repo: repository(input.repo),
		ticket: field(input.ticket, 36, uuid),
		node,
		id,
		pr,
		action,
		head: sha(input.head),
		base: sha(input.base),
		tree: sha(input.tree)
	};
}
