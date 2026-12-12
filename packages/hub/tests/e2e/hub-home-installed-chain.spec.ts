import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { captureNeedsYou as shot } from './hub-home-capture';
import { openAsk, rowOf, talk, widget } from './hub-home-click-through';
import { startInstalledChain } from './installed-chain/chain';
import { joinInstalledChain } from './installed-chain/chainBrowser';
import type { ChainTracker } from './installed-chain/chainTracker.types';
import { asks, note, seed, spec } from './installed-chain/chainData';

/**
 * Home as production runs it: a linked Mac, nothing stored on the Hub, and the installed app's
 * own environment. Every step ends at the Tracker record. Tracker checks are soft, so one run
 * reports each path that is broken. TAKE_SCREENSHOT=true keeps pictures in SCREENSHOT_DIR.
 */
test.setTimeout(240_000);

const soft = expect.configure({ soft: true, timeout: 15_000 });

async function readAsk(page: Page, question: string) {
	await page.goto('/?page=tasks');
	await expect(rowOf(page, question)).toBeVisible({ timeout: 30_000 });
}

async function recorded(tracker: ChainTracker, id: string, answer: object) {
	await soft
		.poll(() => tracker.item(id), { message: `Tracker record of ${id}` })
		.toMatchObject({
			needs_daniel: false,
			answered_by: 'Daniel via Hub',
			answer_origin: 'web',
			...answer
		});
}

async function tapOption(page: Page, tracker: ChainTracker) {
	await readAsk(page, asks.tap.question);
	const panel = await openAsk(page, asks.tap.question);
	await shot(page, '1-read-ask');
	await panel.getByRole('button', { name: /Hold the release/ }).click();
	await recorded(tracker, asks.tap.id, { answer: 'Hold the release', answer_option: 2 });
}

async function answerOther(page: Page, tracker: ChainTracker) {
	await readAsk(page, asks.other.question);
	const panel = await openAsk(page, asks.other.question);
	await panel.getByRole('button', { name: /Other/ }).click();
	const modal = page.getByRole('dialog', { name: 'Other answer' });
	await modal.getByRole('textbox', { name: 'Your answer' }).fill('Ship it after the freeze.');
	await shot(page, '2-other');
	await modal.getByRole('button', { name: 'Send answer' }).click();
	await recorded(tracker, asks.other.id, { answer: 'Ship it after the freeze.' });
}

async function sessionNote(page: Page, tracker: ChainTracker) {
	await page.goto('/?page=tasks');
	const agents = page.getByRole('region', { name: 'Agents', exact: true });
	await agents.getByRole('button', { name: 'Open chat with Chief of Staff' }).click();
	const chat = widget(page);
	await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill(note);
	await chat.getByRole('button', { name: 'Send', exact: true }).click();
	await soft
		.poll(
			() => {
				const thread = tracker.chiefChat();
				if (!thread) return false;
				return thread.notes_log.some(({ text }) => {
					const match = /^Hub message ([a-z0-9]{10})-[0-9a-f]{8} to Chief of Staff: (.+)$/.exec(
						text
					);
					return match?.[1] === thread.id && match[2] === note;
				});
			},
			{ message: 'Tracker records the message on the Chief of Staff thread' }
		)
		.toBe(true);
	await shot(page, '3-session-note');
}

/** Reads the attached spec, then answers from beside it. */
async function viewSpec(page: Page, tracker: ChainTracker) {
	await readAsk(page, asks.spec.question);
	await talk(page, asks.spec.question);
	const chat = widget(page);
	await chat.getByRole('button', { name: /View spec/ }).click();
	const modal = page.getByRole('dialog', { name: new RegExp(spec.title) });
	const heading = modal
		.getByRole('region', { name: 'Document' })
		.getByRole('heading', { name: spec.heading });
	await soft(heading, 'View spec shows the attached document').toBeVisible();
	await shot(page, '4-view-spec');
	if (!(await heading.isVisible())) return;
	await modal
		.getByRole('region', { name: 'Answer' })
		.getByRole('button', { name: /Approve the spec/ })
		.click();
	await recorded(tracker, asks.spec.id, { answer: 'Approve the spec', answer_option: 1 });
}

test('installed config: read, tap, Other, session note and View spec reach the Tracker', async ({
	page
}) => {
	const chain = await startInstalledChain();
	try {
		expect(chain.mac.environmentKeys.filter((key) => key.startsWith('HARNESS_'))).toEqual([]);
		expect(chain.mac.define).toEqual({
			'process.env.HARNESS_HUB_ORIGIN': JSON.stringify(chain.cloud.origin)
		});
		await seed(chain.tracker);
		expect(await chain.cloud.stored()).toEqual([]);
		await joinInstalledChain(page, chain.cloud.origin);
		await test.step('read the ask and tap an option', () => tapOption(page, chain.tracker));
		await test.step('answer with Other', () => answerOther(page, chain.tracker));
		await test.step('send a session note', () => sessionNote(page, chain.tracker));
		await test.step('read the spec and answer', () => viewSpec(page, chain.tracker));
		expect(await chain.cloud.stored(), 'the Hub stores no Home snapshot or document').toEqual([]);
	} finally {
		try {
			await page.unrouteAll({ behavior: 'wait' });
			await page.close();
		} finally {
			await chain.stop();
		}
	}
});
