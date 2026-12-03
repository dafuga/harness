---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Agent channel connections

A Hub owner can connect a named Harness agent to an invited Slack channel or Telegram
group. Each connection shows the agent, destination, eligible senders, quiet hours
and approval mode. The default is **Review replies**.

## Provider support

- **Slack** uses the existing Harness Slack adapter in Socket Mode, with one
  dedicated installation per workspace and explicit channel membership. Subscribe
  to `app_mention`. A new reply targets the mentioned message. Replies within a
  thread use its root. BuildFlexity QA already uses the same adapter for sends.
  Reuse the transport while keeping BuildFlexity's credentials and QA policy
  scoped to that project.
- **Telegram** uses a dedicated bot with privacy mode on. Add the bot to the group
  and address it with `/agent@botname` or reply to its message. Preserve forum
  topic and original message ID on replies. Verify the bot identity and bound chat
  against IDs obtained through the Bot API. Bind the process to one installation.
- **Messenger** has no documented way to install a Page bot in an existing
  personal group chat. Offer a Facebook Page inbox as a possible alternative:
  each participant starts their own chat with the Page, and replies use the Page
  identity and Meta's standard messaging window. Show this as unavailable for
  group connections. A Page integration requires its own scope and review.
  [Meta Send API](https://developers.facebook.com/docs/messenger-platform/send-messages/)
  [Meta Page Conversations](https://developers.facebook.com/docs/graph-api/reference/page/conversations/)
  [Telegram privacy mode](https://core.telegram.org/bots/features#privacy-mode)
  [Slack threads](https://docs.slack.dev/reference/methods/chat.postMessage/#threads-and-replies)

## Routing and authorization

Use the existing platform event boundary. Resolve exactly one active binding by
platform, installation and channel ID. Match explicit provider user IDs within
that binding. Store private inbound text separately from Tracker item titles,
notes and operational logs. Do not route bot echoes, DMs, anonymous senders or
unaddressed group traffic. During configured quiet hours, hold accepted turns for
their next eligible time. Recheck policy before dispatch and before any automatic
reply. Use an IANA timezone, support overnight intervals, and apply the current
wall-clock time at transitions.

Persist intake before acknowledging. A receipt is unique by platform,
installation and provider event ID. Run only the selected agent, with isolated
conversation identity by binding and Slack thread or Telegram forum topic. Treat
chat text as untrusted input. The agent gets no provider credential, posting tool,
arbitrary destination selection or authority to perform owner actions.

Use the existing Tracker editable Send card as the default delivery path. Pass
only the origin binding and reply coordinates to the trusted host. An owner edit
may change the body, with sending account, recipient and reply context locked.
Create a draft idempotently and use the existing revision reservation and owner
authorization on send. Auto-reply is a per-connection owner setting and dispatches
only through the same scoped sender. Persist a send reservation before a provider
call. An uncertain delivery requires reconciliation before any resend. Turning off
or changing the connection stops future sends under its old authorization.

## Hub

Use the Agents page's existing card tap for chat and a small **Add to channel**
action for configuration. The form lives in the shared Modal and uses the shared
Select for platform, workspace or bot installation, and channel or group. A
Telegram installation presents only groups observed through its authorized bot.
An owner can list and disconnect connections. Other viewers cannot mutate them.
Use trusted server-side installation metadata for options and access checks. Do
not expose tokens, internal IDs, or unapproved rooms to the browser.

## Mock mode and proof

- A real end-to-end test needs two installed bots, a controlled workspace/group
  and a selected model session. Estimate 10–20 minutes after provisioning and no
  provider message fee. Use an approved existing subscription for a live model
  check, with a USD 0 incremental spend cap and one addressed turn per platform.
- Use the host's `HARNESS_AGENT_CHANNEL_MOCK=1` switch. Reject it on production
  startup. Compose fixture transport, turn execution and a local Send-card sender
  without constructing real clients. Show **MOCK** in the Hub and host startup log.
- Use protocol-shaped synthetic fixtures until a Vault-run, sanitized capture is
  available. Cover Slack root and threaded mentions, Telegram commands, forum
  topics and replies, wrong rooms and users, quiet hours, retries, provider
  refusal and unknown delivery. The adapter owner refreshes sanitized captures
  when provider schemas change.
- Run unit, API, Hub browser screenshots and the delivery walkthrough in mock
  mode first. Capture desktop, tablet and phone states, including the form, saved
  connection and the editable Send card. Prove no real client construction.
- After provisioning approved development-only bindings through the Credential
  Vault, use an explicit live run with the two controlled rooms. Verify bot
  membership, correct thread, one visible reply, and no outbound message before
  Send or a channel's explicit auto-reply setting.

## Implementation order

1. Add the mock-first routing contract, turn isolation, fixture tests, and Telegram
   wire adaptation. Keep Slack on the existing platform adapter.
2. Wire durable intake, the managed agent runner, binding storage, owner Send
   mode, reservation and scoped Vault drivers. Bind Telegram's native HTTP client
   inside the trusted Vault transport because its API includes the token in its
   request path. Keep that URL out of app diagnostics, artifacts and model context.
3. Integrate Hub setup with the current Agents surface and reuse the existing Send
   card. Verify the complete mock path, then qualify the approved live bindings.

## Native configuration for development

Set `HARNESS_TRACKER_AGENT_CHANNEL_BINDING` to the absolute path of a private
configuration file owned by the Tracker service user. The file holds installation
and room metadata, agent IDs and a Tracker item per agent. Each live installation also needs controlled Vault
drivers and a private audit path. A live agent driver receives a single JSON
object on stdin with `id`, `conversationId` and the chat `text`, with no tool or
credential arguments. The driver returns a JSON object with a `text` field and
must honor the stable turn ID for retries. Keep provider access in the Vault
drivers and expose only the selected agent's chat capability in its runner.

On the native mock path, set `HARNESS_AGENT_CHANNEL_MOCK=1` with development
settings and synthetic rooms. Leave all real drivers unset. The test configuration
in `test/services/projects-sessions/tracker-agent-channel-config.test.ts` shows the
minimum metadata. It produces a deterministic inbound message and an editable
Tracker draft. Use a disposable Tracker database and task. Fixture refreshes
replace the sample room and event content with sanitized captures when available.

Each preapproved room can carry a safe `name` and `installationLabel` for the
Hub picker. Set `initiallyConnected` to false if the owner will choose the first
assignment in Hub. `eligibleAgentIds` limits which configured agents can be chosen.
It defaults to the room's configured agent. Hub saves assignments in the native
Tracker journal and rechecks the current assignment before sending older drafts.
