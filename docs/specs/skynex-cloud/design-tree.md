# Design Tree: Skynex Cloud

## Resolved decisions

- D1: Each person has a Skynex Cloud account. Organization membership is separate and starts with an accepted invitation. One account can belong to several organizations.
- D2: Boards can be personal or organization-owned. A person can share a personal board directly with another account, even when neither belongs to an organization. Board access can be read-only or edit.
- D3: External guests are disabled by default for organization boards. An organization administrator can enable them. An invitation grants access only to the specified board, with the chosen role. It grants no membership and no access to other boards, chats, or models.
- D4: Organizations can make approved models available to their members through API connections. Who supplies and pays for the connection is still open.
- D5: Skynex Cloud is a separate project. The backend uses Rust and targets PostgreSQL 19. The existing local app stays independent.
- D6: Skynex must offer the same personal ChatGPT sign-in experience as OpenCode. Supported model use counts against the signed-in user's plan. This is a personal connection, distinct from an organization API key or a Skynex key issued to a tool.
- D7: Skynex Cloud handles model requests even when the user's computer is off. The pilot cannot depend on a local OpenCode instance.
- D8: Skynex Cloud attributes each model request to the calling user or internal tool key and records the model, time, outcome, and usage reported by the provider. The usage record contains no key secrets or conversation content. Per-caller attribution in Skynex is separate from the provider's account-wide quota or billing.
- D9: When someone signs in to Skynex App, the app automatically loads the Cloud models available to that account in the current personal or organization context. The app uses the Skynex session for access and attribution. The user does not enter an API URL or key, and provider credentials stay on the server. External tools still use their own Skynex keys.

## Open assumptions

- A1: Verify a supported way to use personal ChatGPT sign-in from a hosted service. If that path is unavailable, decide whether to launch the hosted pilot with an organization API connection or wait for subscription support.
- A2: What happens to existing guest access when an administrator disables external sharing after enabling it. This determines what current guests can still see.
- A3: Who supplies and pays for a shared organization model connection, if the pilot includes one. Recommended: the organization supplies its own API account and pays the provider directly.

## Out of scope

- This design does not authorize implementation, deployment, or provider purchases.

## Ready for planning

Pending A1, A2, and A3.
