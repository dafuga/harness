import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';
import { checkSingleInstances } from './build-plan-instance-checks';
import type { Row } from './build-plan-crop-checks.types';

/** The pixel size of the picture cut for one accepted part. */
async function cropSize(file: (name: string) => string, visual: Row[], name: string) {
	const row = visual.find((v) => v.name === name)!;
	expect.soft(row.verdict).toBe('OK');
	const png = await readFile(file(row.image));
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}
export async function checkCropBoundaries(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const selection = await read('step-elements-0-1.json');
	expect(selection.inputs.images).toEqual([]);
	// A union that slices through neighbouring text is refused before any picture check.
	expect.soft(selection.validation).toMatch(/Unread count slices through: .*Unread\./);
	const ids = selection.output.items.flatMap((r: { ids: string[] }) => r.ids);
	// Every pick is a listed row: an element, or a run of loose text.
	expect(ids.every((id: string) => /^[et]\d+$/.test(id))).toBe(true);
	const inventory: string[] = selection.inputs.prompt.split('\n');
	const id = (tag: string) =>
		inventory.find((line) => line.includes('|' + tag + '|'))!.split('|')[0];
	const { visual } = await read('check.json');
	const part = (name: string) => visual.find((v: Row) => v.name === name);
	const [title, count] = [part('Page title'), part('Unread count')];
	// A title sharing its heading element with a breadcrumb is listed as loose text of that heading.
	expect
		.soft(inventory.find((line) => line.includes('|text|')))
		.toMatch(new RegExp('^t\\d+\\|' + id('h1') + '\\|text\\|\\|\\|Inbox\\|'));
	// The header strip is rejected for its button, the heading for its breadcrumb, then the title text is cut alone.
	expect.soft(title).toMatchObject({ verdict: 'fixed', elementIds: [id('text')] });
	expect
		.soft(title.priorFailures)
		.toEqual(['extra: Also shows the Send button', 'extra: Also shows the Mail breadcrumb']);
	const last: string = (await read('step-vision-check-2-0-1.json')).inputs.prompt;
	expect.soft(last).toContain('"contains":["text: Inbox"]');
	// A count the design draws as a bare number passes alone, without its label.
	expect.soft(count).toMatchObject({ verdict: 'OK', elementIds: [id('span')], priorFailures: [] });
	const first = await read('content-check-0.json');
	const kinds = first.failures.map((f: Row & { problem: string }) => f.name + ': ' + f.problem);
	// The row pictured as the day label is passed by the reviewer and rejected by the command.
	const early = 'Note list: clipped, Send button: empty, Page title: extra, Draft list: extra';
	expect.soft(kinds.join(', ')).toBe(early + ', Commit row: unrelated');
	// A retry that grows beyond a crop rejected for extra content is refused before any picture check.
	expect
		.soft((await read('step-elements-2-1.json')).validation)
		.toContain('inside the rejected crop');
	// The sixth crop is checked by a second call running beside the first.
	expect.soft((await read('step-vision-check-0-5-1.json')).validation).toBe('passed');
	const calls = ['0-0', '0-5'].map((call) => read('step-vision-check-' + call + '-1.json'));
	const review = (await Promise.all(calls)).map((step) => step.inputs.prompt).join('\n');
	expect.soft(review).toContain('"contains":["h1: Inbox","a: Mail /","button: Send"]');
	expect.soft(review).toContain('"contains":["span: 7"]');
	expect.soft(review).toContain('"i: m09"');
	expect.soft(review).not.toMatch(/\d+ more/);
	// A link filling a bordered card is cut with that border: the crop is the 62 by 12 card, not its 60 by 10 inside.
	expect.soft(await cropSize(file, visual, 'Draft card')).toEqual([62, 12]);
	// A label picked without its icon is cut as the whole pill it lies in, loose text and element alike.
	expect.soft(await cropSize(file, visual, 'Draft tag')).toEqual([58, 14]);
	expect.soft(await cropSize(file, visual, 'Draft chip')).toEqual([60, 16]);
}

async function checkSectionWrappers(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const selection = await read('step-elements-0-1.json');
	const inventory: string[] = selection.inputs.prompt.split('\n');
	const { visual } = await read('check.json');
	// A frame picked as the bare wrapper around two page sections is refused: the frame is one panel, 60 by 12 with the 4 free pixels under it.
	expect
		.soft(selection.validation)
		.toContain('Panel frame holds whole sections: First panel, Second panel');
	expect.soft(await cropSize(file, visual, 'Panel frame')).toEqual([60, 16]);
	// A bare block holding only pieces that lie inside one larger section is no wrapper: it is cut as picked.
	expect.soft(selection.validation).not.toContain('Drafts block holds');
	// Letters that a tight line height lets hang outside a heading's 6 px box are cut with it.
	expect.soft((await cropSize(file, visual, 'Drafts heading'))[1]).toBeGreaterThan(6);
	const block = inventory.find((line) => line.includes('|section|'))!.split('|')[0];
	const drafts = visual.find((v: Row) => v.name === 'Drafts block');
	expect.soft(drafts).toMatchObject({ verdict: 'OK', elementIds: [block] });
}
export async function checkRejectedCrop(
	root: string,
	env: Record<string, string>,
	{ flag, part, reason }: { flag: string; part: string; reason: string }
) {
	const dir = join(root, 'output/build-plans/ExamplePage');
	const previous = await readdir(dir);
	await writeFile(join(root, 'fixture-bin', flag), '1');
	const result = await runHarness(['plan', 'page', 'ExamplePage'], root, false, env);
	await rm(join(root, 'fixture-bin', flag));
	expect(result.stderr).toContain('Visual verification failed: ' + part);
	expect(result.stderr).toContain('(after 2 automatic retries)');
	const [failed] = (await readdir(dir)).filter((name) => !previous.includes(name));
	const files = await readdir(join(dir, failed));
	expect(files).not.toContain('run.json');
	expect(files).not.toContain('plan.txt');
	const table = await readFile(join(dir, failed, 'crop-review.md'), 'utf8');
	expect(table).toContain('| ' + part + ' | rejected | ' + reason + ' |');
	// Both automatic retries are listed before the review fails closed.
	expect(table).toContain('| ' + part + ' | retry 1 | rejected |');
	expect(table).toContain('| ' + part + ' | retry 2 | rejected | ' + reason + ' |');
}

/** A part rejected through one whole model ladder is started again alone and passes on its first retry. */
export async function checkAutomaticRetry(root: string, env: Record<string, string>) {
	const bin = join(root, 'fixture-bin');
	await writeFile(join(bin, 'reject-ladder'), '1');
	const args = ['plan', 'page', 'ExamplePage', '--json'];
	const run = JSON.parse((await runHarness(args, root, true, env)).stdout);
	await rm(join(bin, 'reject-ladder'));
	await rm(join(bin, 'send-checks'));
	const read = (name: string) => readFile(join(root, run.imageFolder, name), 'utf8');
	const { visual } = JSON.parse(await read('check.json'));
	expect(visual.find((v: { name: string }) => v.name === 'Send button')).toMatchObject({
		name: 'Send button',
		verdict: 'fixed',
		model: 'claude-haiku-5-5',
		retries: [{ attempt: 1, reason: 'Wrong pictured control', model: 'claude-opus-5-5' }]
	});
	// Parts that passed are kept: no other part is retried.
	expect(visual.filter((v: { retries: unknown[] }) => v.retries.length)).toHaveLength(1);
	// Only the rejected part is picked again, from nothing, with every rejection reason passed in.
	const prompt: string = JSON.parse(await read('step-elements-4-1.json')).inputs.prompt;
	const parts = JSON.parse(
		prompt
			.split('\n')
			.find((line) => line.startsWith('Parts: '))!
			.slice(7)
	);
	expect(
		parts.map((p: { name: string; priorIds: string[]; failed: string[] }) => [
			p.name,
			p.priorIds.length,
			p.failed.length
		])
	).toEqual([['Send button', 0, 4]]);
	const table = await read('crop-review.md');
	expect(table).toContain(
		'| Send button | first try | rejected | Wrong pictured control | claude-opus-5-5 |'
	);
	expect(table).toContain('| Send button | retry 1 | passed |');
}

/** The reviewer's picture of one part in the first check: its pixel size and what its row and prompt say. */
async function reviewPicture(file: (name: string) => string, name: string) {
	const steps = (await readdir(file('.'))).filter((n) => n.startsWith('step-vision-check-0-'));
	for (const step of steps.sort()) {
		const prompt: string = JSON.parse(await readFile(file(step), 'utf8')).inputs.prompt;
		const line = prompt.split('\n').find((text) => text.startsWith('Rows: '))!;
		const rows: { name: string; enlarged?: number }[] = JSON.parse(line.slice(6));
		const at = rows.findIndex((row) => row.name === name);
		if (at < 0) continue;
		const jpg = await readFile(file(step.slice(5).replace(/\d+\.json$/, at + '.jpg')));
		// A JPEG states its height, then its width, five bytes into its frame header.
		const frame = jpg.indexOf(Buffer.from([0xff, 0xc0])) + 5;
		const size = [jpg.readUInt16BE(frame + 2), jpg.readUInt16BE(frame)];
		return { size, enlarged: rows[at].enlarged, told: /enlarged \d+ shows/.test(prompt) };
	}
	throw new Error('No reviewer picture of ' + name);
}

/** A part whose pieces lie apart is cut as separate boxes, and a meter passes as its track alone. */
export async function checkSeparatePieces(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const inventory: string[] = (await read('step-elements-0-1.json')).inputs.prompt.split('\n');
	const id = (text: string) => inventory.find((line) => line.includes(text))!.split('|')[0];
	const { visual } = await read('check.json');
	const row = (name: string) => visual.find((v: { name: string }) => v.name === name);
	// The add field between the heading and the rows is left out instead of rejecting the list forever.
	expect.soft(row('Draft list')).toMatchObject({
		verdict: 'fixed',
		elementIds: [id('|h2|'), id('|ol|')],
		priorFailures: ['extra: Also shows the Add a draft field'],
		retries: []
	});
	const checks = await readdir(file('.'));
	const prompts = await Promise.all(
		checks
			.filter((name) => name.startsWith('step-vision-check-'))
			.map(async (name) => (await read(name)).inputs.prompt as string)
	);
	const last = prompts.find((p) => p.includes('"contains":["h2: Drafts","ol: Draft one"]'));
	expect.soft(last).toBeDefined();
	// The track and fill alone are the whole meter: no caption is added on a later try.
	const fill = inventory.find((line) => line.split('|')[1] === id('|Send progress|'))!;
	const meter = { verdict: 'OK', elementIds: [fill.split('|')[0]], priorFailures: [] };
	expect.soft(row('Send progress bar')).toMatchObject(meter);
	// Picked by its fill, a shape inside a control drawn of plain shapes, it is cut as the whole 60 by 8 track, with 4 free pixels left and right.
	expect.soft(await cropSize(file, visual, 'Send progress bar')).toEqual([68, 8]);
	// So small a crop reaches the reviewer enlarged by a stated whole number; the saved crop above stays exact.
	const shown = { size: [544, 64], enlarged: 8, told: true };
	expect.soft(await reviewPicture(file, 'Send progress bar')).toEqual(shown);
	// A crop of fine detail reaches the reviewer at its design size, not shrunk to an even share of the call's bytes.
	const detailed = await cropSize(file, visual, 'Detailed card');
	expect.soft((await reviewPicture(file, 'Detailed card')).size).toEqual(detailed);
	// A card that hides its own overflow is cut whole first try: what the design clips is no crop fault.
	const refused: string = (await read('step-elements-0-1.json')).validation;
	expect.soft(refused).not.toContain('Trimmed card slices through');
	expect.soft(row('Trimmed card').priorFailures).toEqual([]);
	expect.soft(await cropSize(file, visual, 'Trimmed card')).toEqual([62, 16]);
	// The reviewer is told that the crop holds the whole card and which content the design itself cuts short.
	const facts = '"holdsWhole":["article"],"clippedByDesign":["span: Late"]';
	expect.soft(prompts.join('\n')).toContain(facts);
	// A page section cut as one of its three like notes is rejected on the count left out, then cut whole,
	// while sections that are each other's like neighbours, and shared parts, leave nothing out.
	const notes = { verdict: 'fixed', priorFailures: ['clipped: Shows one note of three'] };
	expect.soft(row('Note list')).toMatchObject({ ...notes, elementIds: [id('|Note list|')] });
	const lone = /"name":"(First panel|Trimmed card)"[^}]*likeLeftOut/;
	expect.soft(prompts.join('\n')).not.toMatch(lone);
	await Promise.all([checkSectionWrappers(file), checkSingleInstances(file)]);
}
