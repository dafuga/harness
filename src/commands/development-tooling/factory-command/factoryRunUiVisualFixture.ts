import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { readUiTargetApis } from './factoryRunUiTargetApis';
import { fixtureBytes } from './factoryUiFixtureFile';
import { checkFixtureProps } from './factoryUiFixtureProps';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.object({
	item: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
	name: z.string().min(1).max(256),
	planCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	planSha256: digest,
	designBindingSha256: digest
});
const object = z.custom<Record<string, unknown>>(
	(v) => !!v && typeof v === 'object' && !Array.isArray(v)
);
const target = z.strictObject({ path: z.string().min(1).max(512), props: object });
const document = z.strictObject({ ...identity.shape, targets: z.array(target).min(1).max(100) });
const component = { path: z.string(), componentName: z.string() };
const plan = z.object({
	item: z.string(),
	name: z.string(),
	sections: z.array(z.object({ ...component, id: z.string() })),
	shared: z.array(z.object({ ...component, name: z.string() }))
});
const selected = z.object({
	part: z.string(),
	path: z.string(),
	target: z.string(),
	planSha256: digest
});
const issued = new WeakMap<object, Map<string, string>>();
function invalid(): never {
	throw new ExpectedCliError('Invalid UI visual fixture, target or digest.');
}

function freeze<T>(value: T): T {
	if (value && typeof value === 'object') {
		for (const child of Object.values(value)) freeze(child);
		Object.freeze(value);
	}
	return value;
}

function declared(approved: unknown, scope: z.infer<typeof identity>) {
	const data = plan.parse(approved);
	if (data.item !== scope.item || data.name !== scope.name) invalid();
	const all = [
		...data.sections.map((s) => ({ ...s, part: s.id })),
		...data.shared.map((s) => ({ ...s, part: s.name }))
	];
	return all.map(({ part, path, componentName }) => ({
		part,
		path,
		componentName,
		target: path,
		planSha256: scope.planSha256,
		content: '',
		sharedDependencies: []
	}));
}
function validate(root: string, data: z.infer<typeof document>, approved: unknown) {
	const rows = declared(approved, data);
	const apis = readUiTargetApis(root, data.planCommit, rows);
	const expected = new Map(
		apis.filter((api) => api.props.length).map((api) => [api.path, api.props])
	);
	for (const { path, props } of data.targets) {
		const fields = expected.get(path);
		if (!fields) invalid();
		checkFixtureProps(props, fields);
		expected.delete(path);
	}
	if (expected.size) invalid();
	return new Map(rows.map((row) => [row.part, row.path]));
}

/** Only the build host supplies the verified committed plan and approved design digest. */
export function readUiVisualFixture(
	root: string,
	binding: {
		item: string;
		buildName: string;
		planCommit: string;
		planSha256: string;
		planPath: string;
		approvedPlan: Record<string, unknown>;
		designBindingSha256: string;
	},
	visualFixtureSha256: string
) {
	try {
		const scope = identity.parse({ ...binding, name: binding.buildName });
		const pin = digest.parse(visualFixtureSha256);
		const data = document.parse(fixtureBytes(root, scope.item, scope.planSha256, pin));
		for (const key of identity.keyof().options) if (data[key] !== scope[key]) invalid();
		const parts = validate(root, data, binding.approvedPlan);
		const fixture = freeze({ ...data, visualFixtureSha256: pin });
		issued.set(fixture, parts);
		return fixture;
	} catch {
		return invalid();
	}
}

function verifyRequest(
	req: Record<string, unknown>,
	fixture: ReturnType<typeof readUiVisualFixture>
) {
	for (const key of ['item', 'planCommit', 'planSha256'] as const)
		if (req[key] !== fixture[key]) invalid();
	if (req.buildName !== undefined && req.buildName !== fixture.name) invalid();
	verifyRows(req, fixture);
}

function verifyRows(req: Record<string, unknown>, fixture: ReturnType<typeof readUiVisualFixture>) {
	const rows = z.array(selected).min(1).max(100).parse(req['prepared-targets']);
	const parts = issued.get(fixture);
	const seen = new Set<string>();
	for (const row of rows) {
		if (
			parts?.get(row.part) !== row.path ||
			row.target !== row.path ||
			row.planSha256 !== fixture.planSha256 ||
			seen.has(row.part)
		)
			invalid();
		seen.add(row.part);
	}
	if (!rows.some((r) => r.part === req.part && r.path === req.target)) invalid();
}

function isolate(code: unknown) {
	if (code === undefined) return;
	const files = z
		.object({ files: z.array(z.object({ content: z.string() })) })
		.parse(JSON.parse(z.string().parse(code)));
	for (const { content } of files.files) {
		if (/visual-fixture\.json|build-approvals|factoryRunUiVisualFixture/i.test(content)) invalid();
	}
}

/** Preserve object identity across the trusted host boundary. Serialized lookalikes cannot opt in. */
export function uiVisualFixtureProps(
	req: Record<string, unknown>
): Record<string, unknown> | undefined {
	if (req.visualFixture === undefined) return undefined;
	try {
		const fixture = req.visualFixture as ReturnType<typeof readUiVisualFixture>;
		if (!issued.has(fixture)) invalid();
		verifyRequest(req, fixture);
		isolate(req['ui-part-code']);
		// validate required every existing typed target. Only other declared parts can be empty.
		return fixture.targets.find((t) => t.path === req.target)?.props ?? Object.freeze({});
	} catch {
		throw Object.assign(new Error('Cannot bind approved visual fixture to the tested target.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}
