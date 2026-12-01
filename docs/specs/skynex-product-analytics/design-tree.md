# Design tree: Skynex product analytics

## First desktop phase

- Record only `app_opened`, once per eligible desktop launch. The Settings preference can be changed before configuration; enabling it does not replay the current launch.
- Keep PostHog unconfigured until privacy review and a separate activation decision. Enterprise Mode blocks the startup event and its installation identifier.
- The follow-up adds confirmed conversation creation and accepted prompt submissions. The local desktop renderer checks the runtime that owns the action; the main process admits only the local top-level renderer, validates the event, and applies the privacy gates before sending.
- Feature events use named UI actions. The session switcher opens chat, the context rail opens terminal, browser and whiteboards, sidebar buttons open the whiteboards page and integration catalog, and Settings navigation opens Skills. The corresponding use events come from accepted prompts, confirmed explicit terminal creation, annotation attachment, board creation and successful integration installs. Skills use means an accepted prompt requests skills; it does not measure skill execution. The payload includes only the feature and action enums.
- Active time and agent completion events are not wired. Active time needs a reliable boundary for discarding any interval that overlaps an Enterprise Mode change.

## Resolved decisions

- D1. Measure all Skynex Desktop users. The current audience is the maintainer's team.
- D2. Use the maintainer's PostHog Cloud EU project, including for model and token usage metrics.
- D3. Report aggregate adoption, activity, feature use, and agent tool use. Use a random identifier per installation, excluding names, emails, and conversation content. Counts represent installations, not deduplicated people across devices.
- D4. Analytics is enabled by default once valid configuration exists, with a visible Settings opt-out and clear disclosure. Without valid PostHog configuration, collect no events. Applicable privacy requirements remain a production gate.
- D5. Start with explicit events and active time. Autocapture, heatmaps, and session recordings stay disabled.
- D6. Count active time only while Skynex is in the foreground. Pause after 5 minutes without interaction. Background agent execution alone does not count as human activity.
- D7. Measure interface functions and agent tool categories, including frequency and success or error outcomes. Tool arguments, outputs, and custom names are excluded.
- D8. Preserve long-term history through an owned archive without automatic expiry, alongside PostHog's finite Cloud retention. The maintainer configures storage and exports manually. Provider and export cadence are not selected by this design.
- D9. The initial event catalog and four dashboards below are accepted. Frequency and repeated use indicate adoption; satisfaction is not inferred from clicks.
- D10. Model usage covers calls attributable to local Skynex Desktop, including chat, subagents and automatic tasks. Count the model that actually ran. Report provider-reported input, output, reasoning, cache-read and cache-write tokens separately when present. Include reported usage from failed or cancelled calls. Missing counters remain unknown. Use approved public model labels and group custom or unknown models under Other.

## Event contract

Common properties are an installation identifier, event time, Skynex version, operating-system family, and event schema version. Specific properties use fixed allowlists. A single action is counted once even when several windows observe it. Loading historical conversations does not create usage events.

| Event | Trigger | Specific properties |
| --- | --- | --- |
| `app_opened` | Application startup | None |
| `active_time_recorded` | One summary per minute with actual active seconds | `active_seconds` |
| `feature_used` | Opening a feature or completing a meaningful action, recorded separately | `feature`, `action` |
| `conversation_created` | Confirmed creation of a new conversation | None |
| `prompt_sent` | The server accepts a submitted prompt | None |
| `agent_turn_finished` | A turn completes, fails, or is cancelled | `outcome`, `duration_ms` |
| `agent_tool_finished` | A tool execution finishes | `tool_category`, `outcome`, `duration_ms` |

Feature coverage includes chat, terminal, browser, whiteboards, skills, and integrations. Opening a panel and using it are separate actions. Tool categories describe the operation; raw custom tool names and integration names are not transmitted. Outcomes use controlled values rather than error messages or stack traces.

### Collection boundaries

- Exclude chat text, code, tool arguments and results, filenames, filesystem paths, workspace names, and full URLs, including query strings and session identifiers.
- Apply the allowlist to SDK-added properties as well as application properties. Automatic page, DOM, and location capture must not bypass it.
- Enforce Enterprise Mode restrictions on usage and identifier transmission at the owning boundary.
- Disabling analytics stops further collection and transmission and discards unsent events. Events from the disabled interval are not collected for later upload.
- An opt-out cannot retract a request already delivered. Deletion of stored data is a separate privacy operation, including any manually managed archive where applicable.
- Do not provision services or transmit usage data as part of documenting this design.

## Dashboards

### Adoption and return

- Active installations by day, week, and month, based on meaningful activity rather than application startup alone.
- Return at 1, 7, and 30 days after the first useful interaction.
- A person using two separate installations is counted twice; person-level identification and cross-device linking are outside this version.

### Time and activity

- Total active time and median active time per installation.
- Confirmed conversations created, prompts accepted, and responses completed.
- Unattended foreground time beyond the idle cutoff and background work are excluded from active human usage.

### Features and tools

- Feature adoption and repeated use, distinguishing opening a feature from a meaningful action.
- Tool execution frequency, duration, and outcomes by allowed category.
- Compare adoption breadth and repeat usage rather than labeling the highest event count as a favorite.

### First benefit and failures

- First application opening, first accepted prompt, first completed response, and a subsequent return.
- Error and cancellation rates by Skynex version and operating-system family.
- Funnel events must be attributable to the installation's activity; merely observing an existing conversation is not a new first response.

### Model usage and token consumption

- Rank models separately by calls and reported token volume. Show daily reported token counts by model and category.
- Define totals using the provider's accounting semantics. Some providers include reasoning or cached tokens in another count. Report metric coverage separately from zero use.
- Apply Enterprise Mode and the Settings opt-out before collecting or sending these metrics. Keep prompt, response, session and call identifiers out of the payload. Do not backfill historical sessions.

## Open assumptions to validate before implementation

- A1. Map each event to an existing owner and define meaningful actions per feature. Validate deduplication across windows and attribution when several clients observe the same agent execution.
- A2. Verify SDK defaults, property filtering, identifier behavior, and Enterprise Mode enforcement against current documentation and repository contracts before selecting the implementation.
- A3. Validate privacy disclosure and the enabled-by-default policy for the actual deployment audience before production collection. Random identifiers are pseudonymous and do not establish anonymity.
- A4. Project credentials and destination configuration will be supplied later. Configuration absence must not block local development or start collection.
- A5. The maintainer owns archival setup and its privacy obligations. Historical exports are not automatically available in PostHog dashboards after Cloud retention expires.
- A6. Before adding model usage to the event contract, establish Desktop origin for each supported execution source and a call identity that prevents double counting across windows and reconnects. A shared runtime may also receive calls from excluded clients. Omit calls whose origin or consumption cannot be verified and disclose the resulting coverage limits.

## Out of scope

- Infrastructure provisioning, account creation, bucket configuration, and export jobs.
- Conversation, code, command, or tool-result collection.
- Session replay, heatmaps, automatic DOM capture, and satisfaction surveys.
- Names, email addresses, cross-device identity, and employee-level reports.
- Instrumentation or deployment to other application runtimes without a separate surface decision.
- SDK installation, implementation, commits, deployment, or activation of tracking in this design task.

## Ready for planning

Yes. The product scope and initial measurement contract are agreed. Model usage is in scope for planning. Attribution, deduplication, token accounting and the updated disclosure must be verified before the new metrics are enabled.

## References

- [PostHog product analytics insights](https://posthog.com/docs/product-analytics/insights)
- [PostHog event retention](https://posthog.com/docs/data/events-retention)
- [PostHog S3 batch exports](https://posthog.com/docs/data-pipelines/batch-exports/s3)

The linked PostHog documentation was consulted on 2026-11-26. Recheck provider limits before implementation.
