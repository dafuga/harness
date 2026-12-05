// @harness-uid u_kw7hf3onif
import { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';
import { formatPageStatus } from './formatPageStatus';
import type { PageRow, PageStatus } from './pageStatus.types';
import { pageMeasure, pageRow } from './pageStatusRows';
import { readOriginReceipts } from './readOriginReceipts';
import { designedPages, readPageSource } from './readPageSources';

/** Every page the checkout designs or a receipt on origin names, with how far it is assembled. */
export async function readPageStatus(root: string): Promise<PageStatus> {
	const git = new GitAdapter(root);
	const checkout = await git.run(['rev-parse', 'HEAD']);
	const found = await readOriginReceipts(git);
	const names = new Set([...(await designedPages(root)), ...found.pages.map((page) => page.name)]);
	const pages: PageRow[] = [];
	for (const name of [...names].sort())
		pages.push(pageRow(await readPageSource(root, name), found.pages));
	return {
		checkout,
		origin: { branches: found.branches, receipts: found.count, main: found.main },
		measure: pageMeasure(pages),
		pages,
		skipped: found.skipped
	};
}

/** `harness build status` without an item: the view as text, or as JSON. */
export async function pageStatusReport(root: string, json?: boolean) {
	const status = await readPageStatus(root);
	return json ? JSON.stringify(status, null, 2) : formatPageStatus(status);
}
