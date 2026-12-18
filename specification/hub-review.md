# Hub pages, data sources and backend factories

Source review of [main at e68b846397](https://github.com/dafuga/harness/tree/e68b846397f4f9f45e1bef94d2955faac36b91b1/packages/hub/src), 16 December 2026. This covers the checked-in web app. Runtime availability and the contents of deployed stores were not tested.

**No Hub handler or page in this revision calls a generated backend factory.** The tables name the code doing the work instead. The [routing hints](../src/commands/development-tooling/factory-command/uiWiringApi.ts) can return a proposed factory and path even if neither exists. The four related build receipts for [Reminders](../output/built-factories/RemindersFactory/receipt.json), [Task Detail](../output/built-factories/TaskDetailFactory/receipt.json), [Project Detail](../output/built-factories/ProjectDetailFactory/receipt.json) and [Vault Requests](../output/built-factories/VaultRequestsFactory/receipt.json) record MOCK runs.

## Where real data stops

- **Personal.** With the mock store off, [servePersonal](../packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts) returns an empty owner GET with `mock: false` and rejects writes with 503. A successful empty response cannot establish that someone has no personal items.
- **X feed.** The [form action](../packages/hub/src/routes/x-feed/+page.server.ts) requires development mode and the mock flag. Otherwise it returns 403.
- **Projects.** An owner can receive an empty list when collaboration is disabled. The controller serves `/api/projects`. The proposed `/api/project-overview` has no handler here.
- **Reminders.** The [built UI](../packages/hub/src/built/README.md) is active at `/?page=reminders`. Its adapter combines owner and personal rows. Done and Snooze use chat. The separate `/reminders` route renders the Reports version and reads the owner snapshot.

## Pages

The [routes](../packages/hub/src/routes) below list direct Svelte imports, including conditional dialogs and sign-in gates. The layout also supplies HubAgentDock and the Home source. Brackets denote path parameters.

| Route                                    | Components                                                       | Data path                                                        |
| ---------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| /                                        | HubHome, BrandMark, LoginPanel                                   | Session, Google and email proof, then owner Home                 |
| /about                                   | HomePage                                                         | Public presentation                                              |
| /devices                                 | DeviceListRow, LinkedComputers, LoginPanel, HubFrame             | Account devices and remote hosts                                 |
| /invite/[projectId]/[invitationId]       | HubFrame, InviteAccept, LoginPanel                               | Project invitation acceptance                                    |
| /native/[handoffId]                      | HubFrame, LoginPanel, NativeApproval                             | Native handoff approval and return                               |
| /projects                                | Modal, HubFrame, LoginPanel, ProjectCreate, ProjectList          | Tracker overview, collaboration projects and GitHub repositories |
| /projects/[projectId]/designs/[[canvas]] | HostedDesigns, HubFrame, LoginPanel                              | Project designs at the selected revision                         |
| /projects/[projectId]/harness/[...path]  | HostedWorkspace, HubFrame, LoginPanel                            | Project snapshot, entity reads, discussion and agent API         |
| /projects/[projectId]/members            | HubFrame, LoginPanel, MembersPanel                               | Member list, removal and invitations                             |
| /reminders                               | HubRemindersPage, LoginPanel, HubFrame                           | Owner Home and chat                                              |
| /settings                                | AppearanceSettings, HubFrame                                     | Appearance preferences                                           |
| /tracker-overview                        | ProjectOverview, Notice, DeliveredFeatures, HubFrame, LoginPanel | Overview and delivery media                                      |
| /x-feed                                  | HubFrame, XFeedPanel                                             | Mock-only server action                                          |

### Inside the signed-in root

[HubHome](../packages/hub/src/components/projects-sessions/HubHome.svelte) supplies the header, notifications, dialogs and [workspace](../packages/reports/src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte). [Home reads](../packages/hub/src/components/projects-sessions/hubHomeReads.ts) combine the published snapshot with linked computer reads. Documents and chat can use the link or HTTP. Work and Personal select scope within a page.

| Selector        | Main components                                                | Data or action                                          |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------- |
| ?page=home      | HubPagesShell, HubReplyListCard, HubHomeUsage, HubHomeQuota    | Owner summary, linked computer count and reply drafts   |
| ?view=needs-you | HubHomeCards                                                   | Filtered Home view                                      |
| ?page=tasks     | HubPersonalBoardView, HubReplyDetail, HubPersonalChatOverlay   | Board, replies and draft actions                        |
| ?page=reminders | HubBuiltReminders, HubRemindersPage, ReminderList, ReminderRow | builtRemindersView, owner Home, personal store and chat |
| ?page=agents    | HubPersonalAgentsView, HubHomeAgentsSection                    | Home agents, personal agents and agent controls         |
| ?page=projects  | HubHomeDialogs, HubHomeProjects, ProjectOverview               | Opens a dialog using tracker or hosted projects         |
| ?page=scheduled | HubHomeDialogs, HubHomeSchedule                                | Opens the Home schedule dialog                          |
| ?page=plans     | HubHomeDialogs, HubHomePlans, HubHomePlanDetail                | Opens plans with attached documents and designs         |
| ?page=settings  | AccountMenu                                                    | Signed-in account and navigation                        |

## Endpoint map

All rows below use direct handlers. Each method applies to the listed path unless qualified. Paths in braces name alternatives. A data source describes a code path, without assuming a configured provider or fresh records.

| Method         | Path                             | Implementation and source                                                                     |
| -------------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| GET, PUT       | /api/hub-home                    | serveHubHome reads the cached owner snapshot or accepts a native upload                       |
| POST, DELETE   | /api/hub-home/agents             | browserAgents changes the controlled set                                                      |
| GET, POST, PUT | /api/hub-home/chat               | Browser receipt and queue, native result via D1                                               |
| GET            | /api/hub-home/design             | browseHomeDesign reads the attached canvas                                                    |
| GET, PUT       | /api/hub-home/doc                | Browser document read and native upload. The exported POST falls through to 404 in homePolicy |
| GET, POST      | /api/hub-personal                | servePersonal uses PersonalMockStore or the empty and unavailable responses above             |
| GET, POST      | /api/outgoing-drafts             | serveOutgoingDrafts uses the configured gateway or a separate mock handler                    |
| GET, PUT       | /api/tracker-overview            | serveTrackerOverview reads or publishes an owner projection                                   |
| GET, HEAD      | /api/tracker-overview/deliveries | serveFeatureDeliveries reads the evidence bucket                                              |
| GET, POST      | /api/push                        | servePush reads settings and changes quiet hours                                              |
| GET, POST      | /api/push/sender                 | Sender settings and delivery updates                                                          |
| POST, DELETE   | /api/push/subscription           | Registers or removes browser subscriptions                                                    |
| GET, POST      | /api/speech                      | handleSpeech checks status or transcribes audio                                               |
| GET, HEAD      | /downloads/[asset]               | Asset download handler                                                                        |
| POST           | /x-feed                          | Page action calls XFeedService in development mock mode                                       |

### Dispatchers

[HubApiController](../packages/hub/src/routes/api/%5B...path%5D/hub-api-controller/HubApiController.ts) dispatches authentication, remote and project operations under `/api`. P below means `/api/projects/[projectId]`, H means `/api/remote/hosts/[hostId]`. The [sync dispatcher](../packages/hub/src/routes/api/sync/syncPolicy.ts) handles a separate wildcard.

| Method      | Path                                                               | Handler or operation                                               |
| ----------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| GET         | /api/auth/status                                                   | HubAuthController session status                                   |
| POST        | /api/auth/{challenge,google,logout}                                | HubAuthController challenge, sign-in and logout                    |
| POST        | /api/auth/email/{start,verify}                                     | EmailProofController                                               |
| POST        | /api/auth/native/{start,approve,return,poll,exchange}              | NativeHandoffController                                            |
| GET, POST   | /api/auth/native/devices, /api/account/devices                     | NativeHandoffController lists or removes devices                   |
| GET         | /api/github/{status,connect,callback,repositories}                 | GithubConnectionController                                         |
| POST        | /api/github/disconnect                                             | GithubConnectionController                                         |
| GET, POST   | /api/remote/hosts                                                  | HubRemoteController lists or registers hosts                       |
| GET, DELETE | H                                                                  | Host summary or removal                                            |
| GET, POST   | H/pairing                                                          | Pairing key or request                                             |
| POST        | H/pairing/[pairingId]/{poll,exchange}                              | Relay pairing                                                      |
| GET         | H/connect/[deviceId]                                               | Relay WebSocket upgrade                                            |
| DELETE      | H/devices/[deviceId]                                               | Revoke a device                                                    |
| GET, POST   | /api/projects                                                      | Collaboration listProjects and createProject                       |
| GET         | P                                                                  | getProject and execution availability                              |
| GET         | P/{members,threads}                                                | listMembers and listThreads                                        |
| GET         | P/{designs,registry,snapshot,history,entity,source,messages,image} | Project projection reads                                           |
| GET         | P/{evidence,artifact}                                              | hubEvidenceRead retrieves evidence and media                       |
| POST        | P/agent                                                            | HubAgentController delegates authorized operations to the executor |
| POST        | P/{comments,invitations}                                           | addComment and createInvitation                                    |
| POST        | P/invitations/[invitationId]/accept                                | acceptInvitation                                                   |
| DELETE      | P/members/[memberId]                                               | removeMember                                                       |
| GET, POST   | /api/sync/v1/{chain,grants}                                        | Read or append the chain, read or write grants                     |
| GET, POST   | /api/sync/v1/ops/[scope]                                           | readOps and postOps                                                |
| GET         | /api/sync/v1/objects/[scope]                                       | listObjects                                                        |
| GET, PUT    | /api/sync/v1/objects/[scope]/[id]                                  | getObject and putObject                                            |
| GET         | /api/sync/v1/live                                                  | Live connection                                                    |
| GET, POST   | /api/sync/v1/enroll and /api/sync/v1/enroll/[id]                   | Account enrollment mailbox                                         |

The project controller refuses hosted mutations for runs, plans, approve and changes. The wildcard's exported verbs alone do not establish an operation.

## How to check a future conversion

Start at the page event or read, follow the selected transport and resolve the exact method in the handler. Record the generated step import, its invocation and the adapter it receives. For a linked read, record the device operation instead of inventing an HTTP route. Verify a known record, an empty result and an unavailable source separately. For a write, verify the resulting state through a fresh read.
