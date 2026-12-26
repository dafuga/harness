import type { ReviewMessage } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
import type { AppInspectablePart, AppScreenSize } from './AppWindow.types';
import type { AppEnvironmentItem } from './BrowserBar.types';

export interface AppEnvironmentComments {
	readonly environmentId: string;
	readonly version: string;
	readonly messages: readonly ReviewMessage[];
	readonly consumers?: readonly string[];
	readonly canComment?: boolean;
	readonly openCount?: number;
	readonly openByPart?: ReadonlyMap<string, number>;
}

export interface AppCommentSubmission {
	readonly projectId: string;
	readonly environmentId: string;
	readonly version: string;
	readonly text: string;
	readonly requestId: string;
	readonly compareVersion?: string;
	readonly sendToSession?: boolean;
	readonly threadId?: string;
	readonly part?: string;
	readonly page?: string;
}

export type AppCommentSubmit = (input: AppCommentSubmission) => Promise<'shared' | 'pending'>;

import type { PreviewHeaderProps } from './previewHeader.types';
import type { PreviewPageOption } from './PreviewTopBar.types';

export interface AppPageProps extends PreviewHeaderProps {
	readonly projectId: string;
	readonly projectName?: string;
	readonly environments: readonly AppEnvironmentItem[];
	readonly initialEnvironmentId?: string | null;
	readonly initialScreenSize?: AppScreenSize;
	readonly initialCommentsOpen?: boolean;
	readonly commentsByEnvironment?: Readonly<Record<string, AppEnvironmentComments>>;
	readonly allowedHosts?: readonly string[];
	readonly loading?: boolean;
	readonly error?: string | null;
	readonly openInSecureBrowser?: boolean;
	readonly parts?: readonly AppInspectablePart[];
	readonly pages?: readonly PreviewPageOption[];
	readonly onBack?: () => void;
	readonly onSelectPage?: (pageId: string) => void;
	readonly onPickEnvironment?: (environmentId: string) => void;
	readonly onReload?: (environmentId?: string) => Promise<void> | void;
	readonly onStartEnvironment?: (environmentId: string) => Promise<void> | void;
	readonly onOpenSecureBrowser?: (environmentId: string) => Promise<void> | void;
	readonly onSubmitComment?: AppCommentSubmit;
}
