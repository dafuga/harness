import type { worktreeNode } from '../../support/trackerWorktreeFixture';

export type Node = ReturnType<typeof worktreeNode>;

export type Attempt = ReturnType<Node['attempt']>;
