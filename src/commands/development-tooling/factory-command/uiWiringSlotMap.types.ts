import { z } from 'zod';

export const slotKindSchema = z.enum([
	'label',
	'title',
	'body',
	'chip',
	'date',
	'badge',
	'button',
	'meta',
	'preview'
]);

export const componentSlotSchema = z.strictObject({
	selector: z.string().min(1).max(200),
	kind: slotKindSchema,
	label: z.string().min(1).max(80).optional(),
	source: z.string().min(1).max(200).optional(),
	formatter: z.string().min(1).max(80).optional(),
	emptyText: z.string().min(1).max(160).optional(),
	optional: z.boolean().optional(),
	droppedReason: z.string().min(1).max(200).optional()
});

export const componentSlotMapSchema = z.strictObject({
	component: z.string().min(1).max(260),
	containerSelector: z.string().min(1).max(200),
	slots: z.array(componentSlotSchema).max(40),
	tileVariantField: z.string().min(1).max(120).optional()
});

export type ComponentSlot = z.infer<typeof componentSlotSchema>;
export type ComponentSlotMap = z.infer<typeof componentSlotMapSchema>;

export type DesignView = { viewport: string; html: string };
export type BindingLike = { kind: string; component: string; selector: string; prop: string };
export type RawSlot = { selector: string; tag: string; cls: string; text: string };
export type StateFixtureLike = {
	name: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
};
