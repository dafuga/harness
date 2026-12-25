export type Condition =
	| string
	| { not: Condition }
	| { all: Condition[] }
	| { any: Condition[] }
	| { empty: string }
	| { is: [PageValue, PageValue] };
export type PageValue =
	| string
	| { literal: unknown }
	| { text: string }
	| { first: { when: Condition; then: PageValue }[]; otherwise?: PageValue }
	| { if: Condition }
	| { count: string; where?: Record<string, string | number | boolean | null> }
	| { list: string; as: Record<string, string>; unique?: string }
	| { choose: string; from: string }
	| { action: string; with?: Record<string, PageValue> };
export type PageScope = Record<string, unknown>;
