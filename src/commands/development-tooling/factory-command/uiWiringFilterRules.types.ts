// @harness-uid u_kw7hf3onif
export type UiFilterAllowedValues = '*' | string[] | { notIn: string[] };

export interface UiFilterRule {
	/** CSS selector of the filter control (e.g. "button#pg-filter-blocked"). */
	selector: string;
	/** Bound action prop name (e.g. "filterBlocked"). */
	actionProp: string;
	/** Page collection prop being filtered (e.g. "tasks", "requests", "scheduled"). */
	collectionProp: string;
	/** Record field compared against allowedValues (e.g. "status", "source"). */
	matchField: string;
	/** Allowed field values (case-insensitive): "*" = all, string[] = whitelist, { notIn } = exclusion. */
	allowedValues: UiFilterAllowedValues;
	/** Optional expected empty-state text when 0 rows match. */
	emptyText?: string;
}
