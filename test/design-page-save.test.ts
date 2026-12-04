import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import {
	commitCanvas,
	drawnForReview,
	savePage,
	savedPage,
	savedRecord,
	seedReview
} from './support/design-save-fixture';

const refusal = 'The tracker decision does not approve this item and canvas.';

test(
	'harness design page saves a page drawn from a style only after Daniel approved its canvas',
	() =>
		withTempRepo(async (repo) => {
			const { root, git } = repo;
			const review = await drawnForReview(repo);
			expect(review.canvas).toBe('quota-dialog');
			const { revision } = review;

			// The drawing is committed and nothing names its review: the command says what it needs.
			const unnamed = await savePage(root, 'QuotaDialog');
			expect(unnamed.stderr).toContain('designs/quota-dialog is drawn but not saved');
			expect(unnamed.stderr).toContain('--from');

			// An answer in other words, another person's Approve, an approval of another canvas.
			const refused = [
				{ ...review, answer: 'Both designs look good' },
				{ ...review, by: 'Chief of Staff' },
				{ ...review, canvas: 'hub' }
			];
			for (const answered of refused) {
				await seedReview(root, answered);
				const run = await savePage(root, 'QuotaDialog', ['--from', 'fixture-item']);
				expect([run.code, run.stderr.trim()]).toEqual([1, 'Error: ' + refusal]);
				expect(await savedPage(root, 'QuotaDialog')).toBeUndefined();
			}

			// Daniel's Approve of this canvas at this commit: the command writes the saved page.
			await seedReview(root, review);
			const saved = await savePage(root, 'QuotaDialog', ['--from', 'fixture-item']);
			const record = savedRecord(repo, revision);
			expect(saved.result).toMatchObject({
				...record,
				status: 'approved',
				costUsd: 0,
				manifest: 'designs/pages/QuotaDialog.json'
			});
			expect(await savedPage(root, 'QuotaDialog')).toMatchObject(record);

			// The session's own tracker item and a short id name the same review.
			git('clean', '-q', '-f', 'designs/pages/QuotaDialog.json');
			expect((await savePage(root, 'QuotaDialog', [], 'fixture-item')).result).toMatchObject(
				record
			);
			expect((await savePage(root, 'QuotaDialog', ['--from', 'fixture'])).result).toMatchObject(
				record
			);

			// A review of that item answered otherwise leaves the saved page as it is.
			await seedReview(root, { ...review, answer: 'Request changes' });
			expect((await savePage(root, 'QuotaDialog', [], 'fixture-item')).result).toMatchObject(
				record
			);
			await seedReview(root, review);

			// Bytes changed after the review are not the approved bytes: refused, the save kept.
			await appendFile(join(root, 'designs/quota-dialog/Desktop.html'), '<!-- later -->\n');
			commitCanvas(repo, 'quota-dialog', 'change');
			const moved = await savePage(root, 'QuotaDialog', ['--from', 'fixture-item']);
			expect(moved.stderr).toContain('Artboard bytes do not match');
			expect(await savedPage(root, 'QuotaDialog')).toMatchObject({ revision });
		}),
	240000
);
