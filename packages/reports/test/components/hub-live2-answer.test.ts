import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import AskAnswerForm from '../../src/built/components/AskAnswerForm.svelte';

const options = [
	{ label: 'Wait <em> & "review"' },
	{ label: 'Proceed', recommended: true }
];

function form(selected: number | null, confirm: 'deploy' | 'money' | 'secret', focusFreeText = false) {
	const send = vi.fn();
	const html = render(AskAnswerForm, {
		props: {
			question: 'MOCK decision',
			options,
			selected,
			confirm,
			focusFreeText,
			phase: 'confirming',
			onSubmit: send,
			onConfirm: send
		}
	}).body;
	expect(send).not.toHaveBeenCalled();
	return html;
}

test.each([
	['deploy', 'This starts a deploy.'],
	['money', 'This spends money.'],
	['secret', 'This touches a secret.']
] as const)('MOCK %s confirmation names the original option after recommendation sorting', (kind, warning) => {
	const html = form(0, kind);
	expect(html.indexOf('Proceed')).toBeLessThan(html.indexOf('Wait'));
	const panel = html.split('id="ny-confirm"')[1].split('<button')[0];
	expect(panel).toContain(warning);
	expect(panel).toContain('Wait &lt;em> &amp; "review"');
	expect(panel).not.toContain('Proceed');
	expect(form(1, kind).split('id="ny-confirm"')[1]).toContain('Proceed');
	expect(form(null, kind, true).split('id="ny-confirm"')[1]).not.toContain('Proceed');
});

test('MOCK the checked option alone gets a contrasting radio center', () => {
	for (const selected of [0, 1]) {
		const html = form(selected, 'deploy');
		const rows = html.split('<li ').slice(1).map((row) => row.split('</li>')[0]);
		const checked = rows.filter((row) => row.includes('aria-checked="true"'));
		expect(checked).toHaveLength(1);
		expect(checked[0]).toContain(`data-index="${selected}"`);
		expect(rows.filter((row) => /class="[^"]*\bselected\b/.test(row))).toEqual(checked);
	}
	const source = readFileSync('src/built/components/AskAnswerForm.svelte', 'utf8');
	expect(source).toMatch(/\.selected \.ask-radio\s*\{[^}]*background-color:\s*var\(--hx-color-primary\)/);
});
