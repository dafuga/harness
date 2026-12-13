/** Props accepted by HubProjectDetailPage. */
export interface HubProjectDetailPageProps {
	projectId?: string;
	apps3?: () => void;
	changeHistory?: () => void;
	open?: () => void;
	open2?: () => void;
	open3?: () => void;
	count3Apps?: string;
	projectName?: string;
	projectDescription?: string;
	app1Name?: string;
	app1Kind?: string;
	app2Name?: string;
	app2Kind?: string;
	app3Name?: string;
	app3Kind?: string;
}
