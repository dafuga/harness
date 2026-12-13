const FUNC_STRING_RE = /^\s*(?:\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>|function\s*\()/;
const DATA_IMAGE_RE = /^data:image\//i;
const SECRET_KEY_RE =
	/^(?:api[_-]?key|secret|secret[_-]?key|password|passwd|private[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|client[_-]?secret|signing[_-]?key)$/i;
const SECRET_VALUE_RE =
	/(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|Bearer\s+[A-Za-z0-9._-]{20,})/;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function validateStringFixture(value: string, label: string, issues: string[]): void {
	const propKey = label.split('"').at(-2) ?? '';
	if (FUNC_STRING_RE.test(value)) issues.push(`${label} must not contain a function expression`);
	if (DATA_IMAGE_RE.test(value))
		issues.push(`${label} must not contain a synthetic screenshot data URI`);
	if (SECRET_VALUE_RE.test(value) || (SECRET_KEY_RE.test(propKey) && value.trim().length > 0)) {
		issues.push(`${label} appears to contain a secret or credential; use safe JSON fixture data`);
	}
}

function reportInvalidFixtureType(value: unknown, label: string, issues: string[]): void {
	if (typeof value === 'function') {
		issues.push(`${label} must be a JSON value, not a function`);
		return;
	}
	if (value === undefined || typeof value === 'symbol' || typeof value === 'bigint') {
		issues.push(`${label} must be a valid JSON value (got ${typeof value})`);
		return;
	}
	issues.push(`${label} must be a plain JSON object`);
}

export function validateFixtureValue(
	value: unknown,
	label: string,
	issues: string[],
	depth = 0
): void {
	if (depth > 16) {
		issues.push(`${label} exceeds maximum JSON nesting depth`);
		return;
	}
	if (value === null || typeof value === 'boolean') return;
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) issues.push(`${label} must be a finite number`);
		return;
	}
	if (typeof value === 'string') {
		validateStringFixture(value, label, issues);
		return;
	}
	if (Array.isArray(value)) {
		value.forEach((item, i) => validateFixtureValue(item, `${label}[${i}]`, issues, depth + 1));
		return;
	}
	if (!isPlainObject(value)) {
		reportInvalidFixtureType(value, label, issues);
		return;
	}
	Object.entries(value).forEach(([k, v]) =>
		validateFixtureValue(v, `${label} -> "${k}"`, issues, depth + 1)
	);
}

export function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
	if (isPlainObject(value)) {
		const keys = Object.keys(value).sort();
		return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',') + '}';
	}
	return JSON.stringify(value);
}

/** A static route takes no data props. Never supply fields for dynamic components. */
export function withStaticRouteFixtures<T extends { name: string }>(
	states: T[],
	bindings: { component: string; kind: string }[]
): T[] {
	const routes = new Set(bindings.filter((b) => b.kind === 'route').map((b) => b.component));
	for (const row of bindings) if (row.kind !== 'route') routes.delete(row.component);
	if (!routes.size) return states;
	const empty = Object.fromEntries([...routes].map((path) => [path, {}]));
	return states.map((state) => {
		if (!('fixtureProps' in state) || !isPlainObject(state.fixtureProps)) return state;
		return { ...state, fixtureProps: { ...empty, ...state.fixtureProps } };
	});
}
