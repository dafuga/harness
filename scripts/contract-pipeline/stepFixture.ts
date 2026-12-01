// @harness-uid u_h2cj5iwl23
import { basename, relative } from 'node:path';
import { z } from 'zod';

const name = z.string().min(1).max(200);
const target = { role: name.nullable(), name: name.nullable(), selector: name.nullable() };

/**
 * A browser contract check written as data: what to mount, what the user does, what to read.
 * It has the fields of the generic tester's browser case, so the same data can run there.
 */
export const rowFixture = z.strictObject({
	file: name,
	/** JSON text of the props object. */
	props: z.string().max(3_000),
	answers: z
		.array(
			z.strictObject({
				prop: name,
				how: z.enum(['records', 'returns', 'resolves', 'rejects']),
				/** JSON text of the value; for rejects, the error message. */
				value: z.string().max(1_500).nullable()
			})
		)
		.max(12),
	bindings: z.array(name).max(6),
	children: z.string().max(1_500).nullable(),
	path: name.nullable(),
	actions: z
		.array(
			z.strictObject({
				do: z.enum(['click', 'fill', 'press', 'select']),
				...target,
				value: z.string().max(400).nullable()
			})
		)
		.min(1)
		.max(10),
	checks: z
		.array(
			z.strictObject({
				read: z.enum([
					'count',
					'text',
					'attribute',
					'value',
					'visible',
					'calls',
					'lastCallFirstArgument',
					'bound',
					'path',
					'historyAdded'
				]),
				...target,
				/** The attribute, recorded prop or two-way prop the read names. */
				of: name.nullable(),
				expect: z.union([z.string(), z.number(), z.boolean(), z.null()])
			})
		)
		.min(1)
		.max(8)
});

export type RowFixture = z.infer<typeof rowFixture>;
type Target = { role: string | null; name: string | null; selector: string | null };

const text = (value: unknown) => JSON.stringify(value);

function locator(at: Target): string | undefined {
	if (at.role)
		return `page.getByRole(${text(at.role)}${at.name ? `, { name: ${text(at.name)} }` : ''})`;
	if (at.selector) return `page.locator(${text(at.selector)})`;
	return at.name ? `page.getByText(${text(at.name)})` : undefined;
}

function mountLine(fixture: RowFixture): string {
	const options: Record<string, unknown> = {};
	const put = (key: string, prop: string, value: unknown) =>
		(options[key] = { ...(options[key] as object), [prop]: value });
	const records: string[] = [];
	for (const answer of fixture.answers) {
		if (answer.how === 'records') records.push(answer.prop);
		else if (answer.how === 'rejects') put('rejects', answer.prop, answer.value ?? 'Failed');
		else put(answer.how, answer.prop, JSON.parse(answer.value ?? 'null'));
	}
	if (fixture.children) options.snippets = { children: fixture.children };
	if (fixture.bindings.length) options.bindings = fixture.bindings;
	if (fixture.path) options.path = fixture.path;
	const props = JSON.parse(fixture.props || '{}') as unknown;
	return `await mount(${text(fixture.file)}, ${text(props)}, ${text(records)}, ${text(options)});`;
}

function actionLine(action: RowFixture['actions'][number]): string {
	const at = locator(action);
	const value = text(action.value ?? '');
	if (action.do === 'press')
		return at ? `await ${at}.first().press(${value});` : `await page.keyboard.press(${value});`;
	if (!at) throw new Error('A fixture action needs a role, a name or a selector.');
	if (action.do === 'fill') return `await ${at}.first().fill(${value});`;
	const click = `await ${at}.first().click();`;
	return action.do === 'click' ? click : `${click}\nawait ${at}.first().selectOption(${value});`;
}

function reader(check: RowFixture['checks'][number]): string {
	const at = locator(check);
	const of = text(check.of ?? '');
	const found = (read: string) => {
		if (!at) throw new Error('A fixture check of an element needs a role, a name or a selector.');
		return `async () => ((await ${at}.count()) ? ${read.replaceAll('AT', at + '.first()')} : undefined)`;
	};
	const recorded = (store: string, read: string) =>
		`() => page.evaluate((prop) => { const kept = (globalThis as any).${store}?.[prop]; return ${read}; }, ${of})`;
	switch (check.read) {
		case 'count':
			return found('0').replace('(await', 'await').replace(') ? 0 : undefined)', ')');
		case 'text':
			return found('((await AT.textContent()) ?? "").trim()');
		case 'attribute':
			return found(`await AT.getAttribute(${of})`);
		case 'value':
			return found('await AT.inputValue()');
		case 'visible':
			return found('await AT.isVisible()').replace(': undefined)', ': false)');
		case 'calls':
			return recorded('contractCalls', '(kept ?? []).length');
		case 'lastCallFirstArgument':
			return recorded('contractCalls', 'kept?.length ? kept[kept.length - 1][0] : undefined');
		case 'bound':
			return recorded('contractBound', 'kept');
		case 'path':
			return '() => new URL(page.url()).pathname + new URL(page.url()).search';
		default:
			return 'async () => (await page.evaluate(() => history.length)) - historyStart';
	}
}

/** The statements of one browser test, or nothing when the data cannot be turned into one. */
export function fixtureBody(fixture: RowFixture | null | undefined): string | undefined {
	const parsed = rowFixture.safeParse(fixture);
	if (!parsed.success) return undefined;
	try {
		const lines = [mountLine(parsed.data)];
		if (parsed.data.checks.some((check) => check.read === 'historyAdded'))
			lines.push('const historyStart = await page.evaluate(() => history.length);');
		lines.push(...parsed.data.actions.map(actionLine));
		parsed.data.checks.forEach((check, index) => {
			const read = 'read' + (index + 1);
			const wanted = text(check.expect);
			lines.push(
				`const ${read} = ${reader(check)};`,
				`for (let turn = 0; turn < 40 && (await ${read}()) !== ${wanted}; turn++) await new Promise((next) => setTimeout(next, 100));`,
				`expect(await ${read}()).toBe(${wanted});`
			);
		});
		return lines.join('\n');
	} catch {
		return undefined;
	}
}

/** The script knows which component the unit owns, so a fixture never has to get the path right. */
export function placeFixtures(
	rows: { fixture?: RowFixture | null }[],
	workspace: string,
	sources: string[]
): void {
	const components = sources.filter((source) => source.endsWith('.svelte'));
	if (!components.length) return;
	for (const row of rows) {
		if (!row.fixture) continue;
		const file = row.fixture.file;
		// The exact path first, then the same file name, then the unit's first component.
		const owned =
			components.find((source) => ('/' + source).endsWith('/' + file)) ??
			components.find((source) => basename(source) === basename(file)) ??
			components[0];
		row.fixture.file = relative(workspace, owned);
	}
}

export const fixtureNote =
	'The script wrote the test below from the contract author’s fixture data and ran it; it failed. Keep its mount inputs, actions and expected values where they are right, and change only what the result shows is wrong.';
