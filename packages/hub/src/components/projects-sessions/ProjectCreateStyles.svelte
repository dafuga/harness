<!-- @harness-tier molecule -->
<!-- @harness-uid u_kiwx5uumot -->
<script lang="ts"></script>

<style>
	:global {
		.project-create,
		.project-create-form {
			display: flex;
			flex: 1 0 auto;
			flex-direction: column;
			margin: 0;
		}
		.project-create-body {
			display: flex;
			flex-direction: column;
			gap: 20px;
			padding: 24px;
		}
		.project-create-body p {
			margin: 0;
		}
		.project-create-body > a.outline {
			align-self: flex-start;
			min-height: 44px;
		}
		.project-create-repository {
			display: flex;
			flex-direction: column;
			gap: 8px;
			margin: 0;
			color: var(--hx-color-text-dialog);
			font-size: 13px;
			font-weight: 600;
			line-height: 18px;
		}
		.project-create-repository .report-select select {
			box-sizing: border-box;
			width: 100%;
			height: 42px;
			min-height: 42px;
			margin: 0;
			border: 1px solid var(--hx-color-surface-card-line);
			border-radius: 8px;
			background: var(--hx-color-surface-card);
			color: var(--hx-color-text-dialog);
			font-size: 14px;
		}
		.project-create-repository .report-select select {
			padding: 0 36px 0 12px;
			font-weight: 400;
		}
		.project-create-repository .report-select select:invalid {
			color: var(--hx-color-text-muted);
		}
		.project-create-repository .report-select svg {
			inset-inline-end: 12px;
			width: 12px;
			height: 12px;
		}
		.project-create-form .project-create-submit {
			width: 100%;
			min-height: 44px;
			margin: 4px 0 0;
			border: 0;
			border-radius: 8px;
			background: var(--hx-color-primary);
			color: var(--hx-color-on-accent);
			font-size: 15px;
			font-weight: 650;
			cursor: pointer;
		}
		.project-create-form .project-create-submit:disabled {
			background: var(--hx-color-chip-grey);
			color: var(--hx-color-text-muted);
			opacity: 1;
			cursor: not-allowed;
		}
		.project-create-foot {
			padding: 16px 24px;
			border-top: 1px solid var(--hx-color-option-line);
		}
		@media (max-width: 600px) {
			.project-create-body {
				gap: 18px;
				padding: 20px 20px 0;
			}
			.project-create-repository {
				color: var(--hx-color-text-supporting);
			}
			.project-create-repository .report-select select {
				height: 52px;
				min-height: 52px;
				padding-inline-start: 14px;
				border-color: var(--hx-color-option-line);
				border-radius: 12px;
				background: var(--hx-color-option);
				font-size: 16px;
			}
			.project-create-repository .report-select svg {
				inset-inline-end: 14px;
				width: 20px;
				height: 20px;
			}
			.project-create-repository .report-select select:invalid {
				color: var(--hx-color-text-dialog);
			}
			.project-create-form .project-create-submit:disabled {
				color: var(--hx-color-chip-grey-text);
			}
			.project-create-form .project-create-submit {
				min-height: 52px;
				margin-top: 6px;
				border-radius: 12px;
				font-size: 16px;
			}
			.project-create-foot {
				margin-top: auto;
				padding: 14px 20px 30px;
				border-top-color: var(--hx-color-ask-line);
				background: var(--hx-color-ask);
			}
		}
	}
</style>
