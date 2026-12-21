import { z } from 'zod';

export const commitStateSchema = z.enum(['latest', 'behind', 'branch', 'detached']);
export const testResultSchema = z.object({
	total: z.number().int().nonnegative(),
	passed: z.number().int().nonnegative(),
	failed: z.number().int().nonnegative(),
	status: z.enum(['passed', 'failed', 'unknown']),
	source: z.string()
});
export const commitSummarySchema = z.object({
	sha: z.string().regex(/^[a-f0-9]{40}$/i),
	shortSha: z.string().min(7).max(12),
	message: z.string(),
	author: z.string(),
	time: z.string(),
	branch: z.string().nullable(),
	isMain: z.boolean(),
	pr: z.number().int().positive().nullable(),
	tests: testResultSchema.nullable()
});
export const partHistoryResponseSchema = z.object({
	part: z.string(),
	files: z.array(z.string()),
	currentCommit: z.string().nullable(),
	state: commitStateSchema,
	behindMain: z.number().int().nonnegative().nullable(),
	branch: z.string().nullable(),
	pr: z.number().int().positive().nullable(),
	commits: z.array(commitSummarySchema),
	nearestOnMain: commitSummarySchema.nullable(),
	note: z.string().nullable()
});
export const measurePointSchema = z.object({
	commit: z.string(),
	recordedAt: z.string(),
	transferBytes: z.number().nullable(),
	bundleBytes: z.number().nullable(),
	loadMs: z.number().nullable(),
	renderMs: z.number().nullable(),
	lcpMs: z.number().nullable()
});
export const commitDetailResponseSchema = z.object({
	sha: z.string().regex(/^[a-f0-9]{40}$/i),
	shortSha: z.string().min(7).max(12),
	range: z.boolean(),
	from: z.string().nullable(),
	to: z.string(),
	part: z.string().nullable(),
	onBranch: z.boolean(),
	nearestOnMain: commitSummarySchema.nullable(),
	note: z.string().nullable(),
	message: z.string(),
	author: z.string(),
	time: z.string(),
	branch: z.string().nullable(),
	isMain: z.boolean(),
	pr: z.number().int().positive().nullable(),
	commits: z.array(commitSummarySchema),
	files: z.array(
		z.object({
			path: z.string(),
			added: z.number().int().nonnegative(),
			deleted: z.number().int().nonnegative(),
			binary: z.boolean()
		})
	),
	totalAdded: z.number().int().nonnegative(),
	totalDeleted: z.number().int().nonnegative(),
	diff: z.string(),
	diffTruncated: z.boolean(),
	screenshots: z.object({
		status: z.enum(['available', 'none']),
		message: z.string().nullable(),
		before: z.string().nullable(),
		after: z.string().nullable()
	}),
	measures: z.object({
		status: z.enum(['measured', 'not-measured']),
		message: z.string().nullable(),
		sizeDeltaBytes: z.number().nullable(),
		loadDeltaMs: z.number().nullable(),
		before: measurePointSchema.nullable(),
		after: measurePointSchema.nullable()
	}),
	tests: testResultSchema.nullable()
});
export const partTappedPayloadSchema = z.object({
	type: z.literal('harness:part-tapped'),
	v: z.literal(1),
	part: z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/),
	project: z.string().min(1).max(128),
	from: z.enum(['app', 'prototype']).optional(),
	env: z.string().optional(),
	screen: z.string().optional(),
	platform: z.string().optional(),
	side: z.enum(['left', 'right']).optional()
});

export type CommitState = z.infer<typeof commitStateSchema>;
export type PartCommitSummary = z.infer<typeof commitSummarySchema>;
export type PartHistoryResponse = z.infer<typeof partHistoryResponseSchema>;
export type CommitDetailResponse = z.infer<typeof commitDetailResponseSchema>;
export type PartTappedPayload = z.infer<typeof partTappedPayloadSchema>;

export interface CommitStateBadge {
	kind: CommitState;
	label: string;
	shortLabel: string;
	tone: 'ok' | 'warn' | 'info' | 'muted';
	branch: string | null;
	pr: number | null;
}

export interface PartInspectorSummary {
	id: string;
	title: string;
	kind: string;
	project: string;
	commitState: CommitStateBadge;
	testsLabel: string;
	screenshotNote: string | null;
	measuresNote: string | null;
	openComments: number;
}
