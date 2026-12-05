// @harness-uid u_kw7hf3onif
import type { PageRow, PageStatus } from './pageStatus.types';

const head = [
	...['Page', 'Design', 'Plan', 'Pass', 'Fail', 'Reused', 'Not built', 'Parts'],
	...['Assembled', 'Other plans']
];

function cells(page: PageRow) {
	const parts = page.parts;
	const counted = parts
		? [parts.pass, parts.fail, parts.reused, parts.unbuilt, parts.total]
		: ['-', '-', '-', '-', '-'];
	const assembled = page.state === 'assembled' ? 'yes' : 'no';
	return [page.name, page.design, page.plan, ...counted, assembled, page.otherPlanReceipts].map(
		String
	);
}

function table(rows: string[][]) {
	const widths = head.map((_, column) => Math.max(...rows.map((row) => row[column].length)));
	return rows.map((row) =>
		row
			.map((cell, column) => cell.padEnd(widths[column]))
			.join('  ')
			.trimEnd()
	);
}

const section = (title: string, lines: string[]) =>
	lines.length ? ['', title, ...lines.map((line) => '- ' + line)] : [];

/** Pure: the status view as a terminal reads it. */
export function formatPageStatus(status: PageStatus) {
	const { checkout, origin, measure, pages, skipped } = status;
	const waiting = `${measure.awaitingDesign} awaiting design, ${measure.awaitingPlan} awaiting plan`;
	const main = origin.main
		? `origin main is ${origin.main.slice(0, 12)}`
		: 'origin has no main branch';
	const open = pages.filter((page) => page.design === 'approved' && page.reason);
	return [
		`Pages fully assembled: ${measure.assembled} of ${measure.approved} with an approved design and plan (${waiting}).`,
		`Read ${origin.receipts} receipts on ${origin.branches} build branches of origin; ${main}.`,
		`Designs and plans are those of checkout ${checkout.slice(0, 12)}.`,
		'',
		...table([head, ...pages.map(cells)]),
		...section(
			'Approved designs still open:',
			open.map((page) => `${page.name}: ${page.reason}`)
		),
		...section(
			'Build branches whose receipt is not counted:',
			skipped.map((skip) => `${skip.branch}: ${skip.reason}`)
		)
	].join('\n');
}
