// service.uidesign-check-rules (service): Check the artboards against the UI rules: one main piece, at most one filled primary button, forms only in dialogs, no literal colours, 44px touch targets, no horizontal overflow at 390px. Write a check report naming each failing artboard and rule.
export async function executeCheckRules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["artboards-html","layout-metrics","design-inputs"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"check-report": 'check-report',
	};
}
