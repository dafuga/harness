// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { contractBreaks, editedContract } from './checkChangePlan';
import { proposeDesignPlan, type stageSession } from './designPlanProposal';
import { partChange } from './planChangeRows';
import type {
	ChangeFacts,
	ExistingUnit,
	FittedPart,
	PartFit,
	PlannedPart
} from './planChange.types';

const edit = z.object({
	op: z.enum(['add', 'add-value', 'remove', 'rename', 'change-default']),
	field: z.enum(['inputs', 'outputs', 'errors']).default('inputs'),
	name: z.string().trim().min(1),
	type: z.string().optional(),
	required: z.boolean().optional(),
	default: z.json().optional(),
	to: z.string().optional(),
	value: z.string().optional()
});
const fitStage = z.object({
	fits: z.array(
		z.object({
			part: z.string().trim().min(1),
			unit: z.string().default(''),
			fits: z.boolean().default(true),
			form: z
				.enum(['unchanged', 'optional-prop', 'optional-snippet', 'variant-value', 'incompatible'])
				.default('unchanged'),
			statement: z.string().default(''),
			edits: z.array(edit).default([]),
			variant: z.string().default('')
		})
	)
});
const fitPrompt =
	'Step 4. This page already exists in code and its approved design changed. Say for each part which existing unit implements it today, and how a shared unit may change. Answer every part once.\n' +
	'unit: the title of the listed unit that implements the part today, or "" when none does. Keep a unit that is already given.\n' +
	"fits: false only when the part now does another job than the unit's responsibility states, so a new unit must replace it. Give the reason as statement.\n" +
	'form: only for a part with changed true whose unit has shared true. Other pages use a shared unit, so it may change only by addition. Answer "unchanged" when its present inputs already express the part; "optional-prop" for a new optional input whose default keeps today\'s behaviour; "optional-snippet" for a new optional snippet or slot; "variant-value" for a new value of an existing variant input; "incompatible" when the part needs an input, output or error renamed or removed, a default changed or present output changed.\n' +
	'For the three additive forms give edits, each {op:"add",field:"inputs",name,type,required:false,default} or {op:"add-value",field:"inputs",name,value}, and as statement one sentence saying why every existing user is unaffected. For "incompatible" give variant, the name of a new shared unit that will stand beside the old one, and the reason as statement. Never rename, remove or change a default.';
const key = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** The unit a part is already known to be: one carrying the part's name or the name of its library sheet. */
function namedUnit(part: PlannedPart, units: ExistingUnit[]) {
	const wanted = [part.name, part.library ?? ''].filter(Boolean).map(key);
	return units.find((unit) => unit.names.some((name) => wanted.includes(key(name)))) ?? null;
}
const inputText = (unit: ExistingUnit) =>
	unit.sides.inputs
		.map(
			(i) =>
				i.name +
				(i.required === false ? '?' : '') +
				': ' +
				i.type +
				('default' in i ? ' = ' + JSON.stringify(i.default) : '')
		)
		.join(', ');
function unitOf(part: PlannedPart, fit: PartFit, units: ExistingUnit[]) {
	const unit = namedUnit(part, units) ?? units.find((u) => key(u.title) === key(fit.unit)) ?? null;
	if (fit.unit.trim() && !unit)
		throw new ExpectedCliError(part.name + ': ' + fit.unit + ' is not a listed unit title.');
	return unit;
}
function unitFault(part: PlannedPart, unit: ExistingUnit, fit: PartFit, facts: ChangeFacts) {
	if (!fit.fits && !fit.statement.trim())
		throw new ExpectedCliError(part.name + ': give the reason the unit no longer fits.');
	const { judged, sheetChanged } = partChange(part, facts);
	if (fit.fits && unit.shared && judged) sharedFault(part.name, unit, fit, sheetChanged);
}
/** Refuses an answer that breaks a rule code can measure, naming what to correct. */
function settle(answers: PartFit[], parts: PlannedPart[], facts: ChangeFacts): FittedPart[] {
	return parts.map((part) => {
		const fit = answers.find((a) => key(a.part) === key(part.name));
		if (!fit) throw new ExpectedCliError('Answer every part. Missing: ' + part.name);
		const unit = unitOf(part, fit, facts.context.units);
		if (unit) unitFault(part, unit, fit, facts);
		return { part, unit, fit };
	});
}
function sharedFault(part: string, unit: ExistingUnit, fit: PartFit, sheetChanged: boolean) {
	if (fit.form === 'unchanged' && sheetChanged)
		throw new ExpectedCliError(
			part + ': its design library sheet was redrawn; state the additive change or a variant.'
		);
	if (fit.form === 'incompatible' && !fit.variant.trim())
		throw new ExpectedCliError(part + ': name the variant that stands beside ' + unit.title + '.');
	if (fit.form === 'unchanged' || fit.form === 'incompatible') return;
	const breaks = contractBreaks(unit.sides, editedContract(unit.sides, fit.edits));
	if (breaks.length)
		throw new ExpectedCliError(
			'Incompatible shared change: ' +
				breaks.map((b) => part + ' ' + b).join('; ') +
				'. Other pages use ' +
				unit.title +
				': give an additive edit, or plan a variant with form "incompatible".'
		);
	if (!fit.edits.length || !fit.statement.trim())
		throw new ExpectedCliError(part + ': an additive form needs its edits and a statement.');
}
/**
 * Links each planned part to the existing unit that implements it and asks how a shared unit may
 * change. Names settle what they can; one text model step answers the rest and is checked by rule.
 */
export async function fitParts(
	session: ReturnType<typeof stageSession>,
	parts: PlannedPart[],
	facts: ChangeFacts
): Promise<FittedPart[]> {
	const { units, basis } = facts.context,
		asked = parts.filter((part) => part.group !== 'page');
	if (!units.length || !asked.length) return parts.map((part) => ({ part, unit: null, fit: null }));
	const rows = asked.map((part) => ({
		name: part.name,
		description: part.description,
		kind: part.group,
		unit: namedUnit(part, units)?.title ?? '',
		changed: partChange(part, facts).judged
	}));
	const listed = units.map((unit) => ({
		title: unit.title,
		responsibility: unit.responsibility,
		shared: unit.shared,
		inputs: inputText(unit)
	}));
	let settled: FittedPart[] = [];
	await proposeDesignPlan(
		session,
		{
			stage: 'fit',
			schema: fitStage,
			images: [],
			prompt: [
				fitPrompt,
				'Change requested: ' + JSON.stringify(basis.change ?? 'not recorded'),
				'Parts: ' + JSON.stringify(rows),
				'Units: ' + JSON.stringify(listed)
			].join('\n')
		},
		(result) => void (settled = settle(result.fits, asked, facts))
	);
	return [
		...parts
			.filter((part) => part.group === 'page')
			.map((part) => ({ part, unit: null, fit: null })),
		...settled
	];
}
