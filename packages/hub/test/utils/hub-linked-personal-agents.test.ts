import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import { fieldsOf, mac, now, question, recent, task, tomorrow } from '../support/linkedReadsMac';
import type { Row } from '../support/linkedReadsMac.types';

beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const visible = [
	task('seen', { title: 'Invented work', status: 'in_progress' }),
	task('plan1', { kind: 'plan', title: 'Invented plan' }),
	task('soon', { kind: 'reminder', title: 'Invented errand', remind_at: tomorrow })
];

async function everything(rows: Row[]) {
	const { ask } = mac(rows);
	const answers = homeReadMethods.map(async (method) => [
		method,
		await ask(method, fieldsOf(method))
	]);
	return Object.fromEntries(await Promise.all(answers));
}

const names = [
	'personal',
	'dad',
	'family',
	'doc',
	'claire',
	'boating',
	'coach',
	'life-coach',
	'recruiting'
];
const written = [...names, 'personal-home', ' Life  Coach ', 'DAD', 'Recruiting '];
const cases = written.flatMap((name) => [
	{ by: 'agent', name, mark: { agent: name } },
	{ by: 'project', name, mark: { agent: 'harness', project: name } }
]);

test.each(cases)('work with the $by "$name" changes no answer and no total', async (one) => {
	const { name, mark } = one;
	const secret = {
		...mark,
		title: 'Zebra lesson',
		notes_log: [{ at: recent, text: 'Zebra note' }]
	};
	const step = (id: string, parent: string, more: Row = {}) =>
		task(id, { title: `Zebra ${id}`, parent, ...more });
	const rows = [
		task('zebra1aaaa', { ...secret, ...question }),
		task('zebra2aaaa', { ...secret, kind: 'plan' }),
		task('zebra3aaaa', { ...secret, kind: 'reminder', remind_at: tomorrow }),
		task('zebra4aaaa', { ...secret, status: 'in_progress' }),
		task('zebra5aaaa', { ...secret, status: 'done' }),
		step('zebra6aaaa', 'zebra2aaaa', question),
		step('zebra7aaaa', 'zebra6aaaa', { status: 'in_progress' }),
		step('zebra8aaaa', 'zebra7aaaa', { kind: 'reminder', remind_at: tomorrow })
	];
	const answers = await everything([...visible, ...rows]);
	const text = JSON.stringify(answers).toLowerCase();
	expect(text).not.toContain('zebra');
	expect(text).not.toContain(`"${name.trim().toLowerCase()}"`);
	expect(answers).toEqual(await everything(visible));
	for (const { id } of rows)
		expect(await mac([...visible, ...rows]).ask('homeTaskDetail', { itemId: id })).toMatchObject({
			task: null
		});
});
