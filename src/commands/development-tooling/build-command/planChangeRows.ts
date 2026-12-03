// @harness-uid u_kw7hf3onif
import { editedContract } from './checkChangePlan';
import { overlaps } from './designChangeRegions';
import type {
	ChangeFacts,
	ChangeRow,
	CompatibleForm,
	ExistingUnit,
	FittedPart,
	PartChange,
	PartFit,
	PlannedPart
} from './planChange.types';

/** What code measured about a part: whether its crop changed and whether its library sheet was redrawn. @pure */
export function partChange(part: PlannedPart, facts: ChangeFacts): PartChange {
	const { context, regions } = facts;
	const changed = regions.some((region) => overlaps(part.rect, region));
	const sheetChanged = Boolean(part.library) && context.changedSheets.includes(part.library!);
	return { changed, sheetChanged, judged: changed || sheetChanged || part.decision === 'adapt' };
}
const nowhere = { unit: null, source: null, contract: null, tests: [] as string[], shared: false };
const located = (unit: ExistingUnit | null) =>
	unit
		? {
				unit: unit.id,
				source: unit.source,
				contract: unit.contract,
				tests: unit.tests,
				shared: unit.shared
			}
		: nowhere;
/** A shared unit that cannot change by addition is left alone; a new variant is planned beside it. */
function variant(part: PlannedPart, unit: ExistingUnit, fit: PartFit, statement: string) {
	return {
		...nowhere,
		action: 'new' as const,
		reason: statement || 'No additive change fits; a variant stands beside the unit.',
		variantOf: unit.id,
		variant: fit.variant.trim() || part.name
	};
}
/** An additive change to a shared unit, with every user whose tests must still pass. */
function adaptation(unit: ExistingUnit, fit: PartFit, statement: string) {
	return {
		action: 'adapt' as const,
		reason: statement,
		users: unit.users,
		compatibility: {
			form: fit.form as CompatibleForm,
			statement,
			edits: fit.edits,
			before: unit.sides,
			after: editedContract(unit.sides, fit.edits)
		}
	};
}
function sharedDecision(
	part: PlannedPart,
	unit: ExistingUnit,
	fit: PartFit | null,
	judged: boolean
) {
	if (!judged || !fit)
		return { action: 'keep' as const, reason: 'The shared unit is drawn as before.' };
	const statement = fit.statement.trim();
	if (fit.form === 'incompatible') return variant(part, unit, fit, statement);
	if (fit.form !== 'unchanged') return adaptation(unit, fit, statement);
	const reason = statement || "The unit's present inputs already express this part.";
	return { action: 'keep' as const, reason };
}
function ownDecision(changed: boolean, facts: ChangeFacts) {
	if (!changed)
		return {
			action: 'keep' as const,
			reason: 'No changed region of the design touches this part.'
		};
	const reason = facts.context.basis.previous
		? 'A changed region of the design touches this part.'
		: 'No earlier approved design to compare; treated as changed.';
	return { action: 'adapt' as const, reason };
}
function unitDecision(
	fitted: FittedPart & { unit: ExistingUnit },
	facts: ChangeFacts,
	at: PartChange
) {
	const { part, unit, fit } = fitted;
	if (fit && !fit.fits) {
		const reason = fit.statement.trim() || 'The existing unit does another job than this part.';
		return { action: 'replace' as const, reason };
	}
	if (unit.shared && part.group !== 'page') return sharedDecision(part, unit, fit, at.judged);
	return ownDecision(at.changed || at.sheetChanged, facts);
}
function decide(fitted: FittedPart, facts: ChangeFacts): ChangeRow {
	const { part } = fitted,
		measured = partChange(part, facts),
		page = part.group === 'page';
	const unit = page ? facts.context.target : fitted.unit;
	const sheet = part.group === 'shared' ? { sheetChanged: measured.sheetChanged } : {};
	const base = { part: part.name, group: part.group, image: part.image, changed: measured.changed };
	const row = { ...base, ...located(unit), ...sheet };
	if (unit) return { ...row, ...unitDecision({ ...fitted, unit }, facts, measured) };
	const reason = page
		? 'No registered unit exists for this page.'
		: 'No existing unit implements this part.';
	return { ...row, action: 'new', reason };
}
/**
 * Gives every part of a changed page one decision: keep its unit, adapt it, build it new or replace
 * it. A unit only this page uses that no part of the new design is linked to is listed as gone.
 * @pure
 */
export function decideChangeRows(fitted: FittedPart[], facts: ChangeFacts): ChangeRow[] {
	const rows = fitted.map((part) => decide(part, facts));
	const used = new Set(fitted.map((f) => f.unit?.id));
	const gone = facts.context.units
		.filter((unit) => unit.owned && !used.has(unit.id))
		.map(
			(unit): ChangeRow => ({
				part: unit.title,
				group: 'gone',
				image: null,
				changed: true,
				...located(unit),
				action: 'replace',
				reason: 'No part of the new design uses this unit.'
			})
		);
	return [...rows, ...gone];
}
