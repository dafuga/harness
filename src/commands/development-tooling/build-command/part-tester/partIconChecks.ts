// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import { iconGap, sameIcon } from './iconShape';
import type { PartIcon, SeenIcon } from './partIcon.types';
import type { LookSaid, SeenLook } from './partLook.types';
import { rowLabel } from './partOrder';
import type { RowFailure } from './partTester.types';

const most = 6;
const count = (icons: number) => `${icons} ${icons === 1 ? 'icon' : 'icons'}`;

/** A row the design paints with a token is painted with it, whatever the theme makes of it. */
export function tokenSaid(row: ContractRow, seen: SeenLook): LookSaid {
	const wanted = row.look?.paint;
	if (!wanted?.length || !seen.paint) return undefined;
	const { painted, unknown, ground } = seen.paint;
	if (painted.length || wanted.every((name) => unknown.includes(name))) return undefined;
	return [
		`${rowLabel(row)} on a background of ${wanted[0]}, as the design has it`,
		ground ? `its background is ${ground}` : 'no background painted on it'
	];
}

/** The built icon nearest to a design icon among those not yet taken, with how far it is. */
function nearest(icon: PartIcon, built: SeenIcon[], taken: Set<number>) {
	let best: { at: number; gap: number } | undefined;
	built.forEach(({ points }, at) => {
		if (taken.has(at) || !points) return;
		const gap = iconGap(icon.points, points);
		if (!best || gap < best.gap) best = { at, gap };
	});
	return best;
}

/** What is told of a design icon no built icon draws: the one drawn in its place, or none. */
function iconFailure(icon: PartIcon, other: SeenIcon | undefined, drawn: [number, number]) {
	const none = `no icon: the part draws ${count(drawn[0])} where the design draws ${drawn[1]}`;
	const seen = other ? `another icon${other.mark ? `: ${other.mark}` : ''}` : none;
	const beside = icon.by ? ` beside "${icon.by}"` : '';
	const mark = icon.mark ? `: ${icon.mark}` : '';
	return { expected: `the icon${beside} (${icon.id}) drawn as the design has it${mark}`, seen };
}

/**
 * Pure: the icons the design draws against the icons a person sees in the build. One built icon
 * stands for one design icon. An icon is the same when its outline is: the box it is drawn in
 * and its line width do not count. A built icon whose outline was not read stands for any.
 */
export function iconFailures(
	icons: PartIcon[] | undefined,
	built: SeenIcon[] | undefined,
	place: { check: RowFailure['check']; viewport: string }
): RowFailure[] {
	if (!icons?.length || !built) return [];
	const taken = new Set<number>();
	const open = icons.filter((icon) => {
		const near = nearest(icon, built, taken);
		if (!near || near.gap > sameIcon) return true;
		taken.add(near.at);
		return false;
	});
	const failures: RowFailure[] = [];
	for (const icon of open) {
		const unread = built.findIndex(({ points }, at) => !points && !taken.has(at));
		const other = unread < 0 ? nearest(icon, built, taken)?.at : unread;
		if (other !== undefined) taken.add(other);
		if (unread >= 0) continue;
		const said = iconFailure(icon, built[other ?? -1], [built.length, icons.length]);
		failures.push({ row: icon.id, ...place, ...said });
	}
	return failures.slice(0, most);
}
