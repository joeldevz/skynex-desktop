# Diseño de retención — Skynex

## 1. Alcance y fuentes
- Producto y raíz autorizada: Skynex, `/home/clasing/umibu/openchamber-skynex`.
- Fecha de actualización: 2026-11-21.
- Modo: completo.
- Documentación consultada: `README.md`; `packages/docs/README.md`; `packages/docs/content/docs/quickstart.mdx`; `packages/docs/content/docs/chats.mdx`; `packages/docs/content/docs/session-goals.mdx`.
- Initial analysis used documentation only. Section 15 adds a subsequent live UI inspection on 2026-11-21. Earlier statements about missing UI evidence refer to that initial analysis.
- El archivo es nuevo. No había notas previas que conservar.

## 2. Comprensión del producto
- **CONFIRMADO**, público y resultado objetivo: la persona aprobó usar como hipótesis de trabajo a desarrolladores que coordinan trabajo de agentes, con el resultado útil de llevar tareas de código desde el prompt hasta un cambio revisado. Fuente: respuesta de la persona en esta sesión, 2026-11-21.
- **OBSERVADO**, producto: Skynex se presenta como un workspace de código abierto para ejecutar y revisar trabajo de codificación con IA en desktop, web, VS Code y móvil. Permite iniciar trabajo, revisar cambios y continuar entre dispositivos. Fuente: `README.md`, líneas 7-11 y 35-37.
- **OBSERVADO**, acción/beneficios posibles: sesiones con objetivos, ejecuciones paralelas, walkthroughs de cambios, preview, contexto de GitHub, notificaciones, programación, notas y controles de trabajo. Fuente: `README.md`, líneas 15-49.
- **OBSERVADO**, primer recorrido de web/CLI documentado: instalar OpenCode y Skynex, ejecutar el CLI, abrir la URL y opcionalmente iniciar un túnel para el teléfono. La guía advierte que sus requisitos dependen de una versión aún no publicada en la fecha de lectura. Fuente: `packages/docs/content/docs/quickstart.mdx`, líneas 8-20.
- **OBSERVADO**, recorrido de una sesión de objetivo: activar el control de objetivo, escribir y enviar un objetivo autocontenido; Skynex continúa el trabajo, puede detenerse por éxito, bloqueo o límites, y notifica el resultado. La persona puede pausar, reanudar y detener. Fuente: `packages/docs/content/docs/session-goals.mdx`, líneas 8-21, 34-48 y 56-68.
- **HIPÓTESIS**, frecuencia natural: retorno cuando hay otra tarea de programación que conviene delegar o revisar, con frecuencia variable según el trabajo de cada persona. No se presupone uso diario.
- **PENDIENTE**, recorrido usado realmente, pasos hasta el primer cambio revisado, abandono, fuentes de adquisición, perfiles prioritarios y frecuencia observada.
- **CONFIRMADO**, evidencia de retención: la persona indicó que no tiene datos de uso disponibles. Fuente: respuesta de la persona en esta sesión, 2026-11-21.

## 3. Objetivo y límites
- Objetivo provisional: ayudar a desarrolladores a obtener y revisar resultados útiles de trabajo con agentes, y volver cuando surja la siguiente tarea pertinente.
- No hay métrica, cohorte ni ventana confirmadas.
- Preservar control sobre agentes, gasto, permisos, pausa y cierre. No recomendar presión, urgencia fabricada, actividad diaria como objetivo ni seguimiento indiscriminado.

## 4. Decisiones confirmadas
| ID | Decisión | Motivo | Fuente | Fecha |
| --- | --- | --- | --- | --- |
| DEC-01 | Usar como hipótesis primaria a desarrolladores que coordinan trabajo de agentes y cuyo resultado útil es llevar tareas de código desde el prompt hasta un cambio revisado. | Foco inicial para el análisis. | Respuesta de la persona en esta sesión. | 2026-11-21 |
| DEC-02 | No hay datos de uso disponibles para este análisis. | Mantener el diagnóstico provisional y centrado en resultados de usuario. | Respuesta de la persona en esta sesión. | 2026-11-21 |

## 5. Hipótesis y preguntas pendientes
| ID | Estado | Dato o hipótesis | Fuente | Impacto | Cómo resolverlo |
| --- | --- | --- | --- | --- | --- |
| HYP-01 | HIPÓTESIS | La necesidad de retorno aparece cuando hay una tarea nueva o un resultado de agente que revisar. | Comprensión provisional del producto y DEC-01. | Define una frecuencia irregular y ligada a trabajo real. | Contrastar con entrevistas o datos agregados de uso, si se autorizan. |
| Q-01 | PENDIENTE | Qué etapa del recorrido pierde más personas o tiempo. | Sin analítica ni observación de sesiones. | Cambia la prioridad entre instalación, primera tarea, revisión y retorno. | Recorrido observado y métricas mínimas de finalización, previa autorización. |
| Q-02 | PENDIENTE | Qué resultado quiere priorizar el equipo y qué coste no debe aumentar. | No especificado. | Limita la selección de cambios y métricas. | Confirmar con la persona responsable del producto. |

## 6. Diagnóstico y evidencia
**OBSERVADO:** Skynex describes a broad path from starting agent work through reviewing changes and continuing across devices. The docs also document goals, multi-run, preview, GitHub context, scheduled work, notes and reusable project actions. Sources: `README.md`, lines 15-49; `packages/docs/content/docs/session-goals.mdx`.

**HIPÓTESIS:** The outcome that should make a developer return is confidence that Skynex helped complete and review a coding task, followed by a convenient starting point for the next relevant task. The product has mechanisms that could support this, but this review has no evidence about adoption or which capability creates the most value.

The main diagnostic gap is the path from a new user's first open to their first reviewed change. The current docs describe CLI setup and some feature paths, but there is no observed end-to-end journey, UI inspection, or usage data. Retention rate and daily frequency would be poor stand-ins until the natural work cycle and useful completion are known.

## 7. Activación — activation-design
**Alcance y evidencia:** Reviewed README, Quickstart and Session Goals docs. No UI or mobile ergonomics inspection was possible from these sources. No observed step count or error data.

**Hallazgo ACT-01, HIPÓTESIS:** The first meaningful benefit is likely a useful agent result that the person can inspect and decide about, rather than installing or opening Skynex. The documented web/CLI path includes installation, server launch and opening a URL; the quickstart notes that the listed release prerequisites were not yet published. Source: `quickstart.mdx`, lines 8-20. This setup may delay first value for CLI users; the size of that friction is unknown.

**Propuesta ACT-01:** Inspect and test the actual first-run path for each supported entry surface. If users cannot tell how to start a small, bounded task and review the result, consider one optional, dismissible path that gets them to that outcome while preserving model, permission, and task choices. Do not add a forced tutorial or preselected consent. Benefit hypothesis: more people reach a first reviewable result. Tradeoff: extra onboarding can slow experienced users and cannot replace the real setup needed by the chosen surface.

**Recorrido actual:** Web/CLI documentation says install OpenCode and Skynex, run `skynex-app`, open the printed URL, optionally start a tunnel for phone access. Desktop download and other surfaces have separate routes. Actual step count to first reviewed change is pending.

**Comprobación:** Observe first-time users attempting a small coding task through review on their chosen surface. Record completion, points of uncertainty, setup failures, and whether they can explain the resulting diff. Do not infer success from app open or account/session creation. No test has been run.

## 8. Interacción y continuidad — engagement-design
**Alcance y evidencia:** Reviewed documented product capabilities and session-goal controls. No session recordings, user reports, or completion data.

**Hallazgo ENG-01, OBSERVADO:** Session Goals provide a clear action-response cycle: set an objective, the agent works and the auditor evaluates, then the goal completes, blocks, or reaches a limit. Pause, resume, stop, budgets, and a final notification are documented. Source: `session-goals.mdx`, lines 34-62. This gives people visible ways to control long-running work.

**Hallazgo ENG-02, HIPÓTESIS:** A coding task can end with a useful review, a blocked state, or a complete result. The next decision may be less clear when the task ends. The README documents Changes Walkthrough, Preview and GitHub actions, but the reviewed docs do not establish their presentation at task completion.

**Propuesta ENG-01:** Keep task completion and blocked states legible, with an optional next action tied to the result, such as inspect the diff, open the walkthrough, or continue in a new task. Keep a clear stop/close path and do not auto-start another run. Benefit hypothesis: fewer stalled handoffs after the agent produces work. Tradeoff: extra choices can add clutter; show only actions applicable to the result.

**Comprobación:** In an observed task walkthrough, ask users what happened, whether the result is ready for review, and what they would do next. Check task resolution and user-reported control, not session length. No evidence of repetitive-use fatigue or need for variable rewards exists; no gamification or notification expansion is proposed.

## 9. Valor acumulado — compounding-value
**Alcance y evidencia:** README and Chats docs were consulted. Persistence and synchronization behavior across all surfaces was not audited.

**Hallazgo VAL-01, OBSERVADO:** Skynex supports project context and reusable work material such as notes, todos, plans, project actions, session history, and cross-device continuation. Sources: `README.md`, lines 35-49; `chats.mdx`, lines 31-41. These can reduce repeated setup and preserve decisions, but their actual reuse and portability are unmeasured.

**Propuesta VAL-01:** Make the relevant existing project context visible when a person resumes work, with clear controls to edit or ignore it. Reuse only explicit project notes, saved plans/actions, and the session context the person selected. Benefit hypothesis: returning users spend less effort reconstructing task context. Tradeoff: stale or irrelevant context can mislead the agent or create noise. The proposal does not assume automatic personalization or additional click tracking.

**Comprobación:** For a returning task, compare whether users can find and correctly use relevant saved context, whether they need to correct it, and whether the context improves task setup in their judgment. Verify data scope and persistence before claiming cross-device continuity for a particular item. No storage behavior beyond the cited chat-folder docs was confirmed here.

## 10. Síntesis priorizada
| Prioridad | IDs relacionados | Cambio | Beneficio esperado | Evidencia | Esfuerzo y riesgos |
| --- | --- | --- | --- | --- | --- |
| 1 | ACT-01 | Observe first use through a reviewable result; only then consider a small optional first-run path for demonstrated friction. | More users may reach the first useful outcome. | Current setup flow is documented; end-to-end completion is unknown. | Observation is modest effort. Any onboarding change needs product approval and must not slow experienced users. |
| 2 | ENG-01 | Make result status and applicable review/continuation options clear at task end, with an explicit stop. | Fewer users may stall at handoff while retaining control. | Completion controls exist; the end-of-task presentation is unverified. | UI work may add clutter or encourage unnecessary continuation. |
| 3 | VAL-01 | Expose relevant existing project context on return with edit/ignore controls. | Less context reconstruction may be needed. | Notes, plans, actions and history are documented; reuse and persistence scope need verification. | Risk of stale context and cross-surface differences. |

These are hypotheses for product discussion, not implementation authorization. A simpler outcome may be to keep the current behavior if observation finds no meaningful friction.

## 11. Experimentos — retention-experiments
**EXP-01, origen ACT-01, ENG-01, propuesto, no ejecutado.** For first-time developers attempting a small coding task, observing the current path and an optional guided path may show whether the guided path helps them reach and understand a reviewable result. Method: moderated usability sessions or an unmoderated prototype test, after product approval. Comparison: current first-use path versus the proposed optional path. Primary measure: proportion of participants who complete the task and correctly identify the change they would review, with denominator equal to participants who begin the task. Guardrails: setup failures, time spent on setup, confusion about permissions/model choice, and ability to stop. Missing: eligible audience, baseline completion, task definition, and relevant UI flow. Decide whether to iterate based on observed completion and user understanding without worsening guardrails; thresholds require product input. Do not run an A/B or claim population-level retention from a small usability sample.

**EXP-02, origen ENG-01, VAL-01, propuesto, no ejecutado.** For developers resuming a project, showing relevant saved context and an optional review/continue choice may reduce reconstruction effort while preserving control. Method: observe returning-task walkthroughs using existing behavior and a prototype. Primary measure: whether the participant finds, verifies, and uses relevant context to start the next task or review the result. Guardrails: stale-context corrections, irrelevant suggestions, and whether participants can dismiss or stop. Missing: persistence scope, eligible population, baseline, and a definition of relevant context. Decide to adopt only if observed usefulness outweighs confusion, with numeric threshold still pending. No experiment or user contact has occurred.

No retention lift, duration, sample size, or statistical result is estimated.

## 12. Cobertura del kit
| Skill | Estado | Motivo y evidencia |
| --- | --- | --- |
| activation-design | Ejecutada | ACT-01; documentación de Quickstart y README revisada, recorrido real no observado. |
| engagement-design | Ejecutada | ENG-01; objetivos y controles documentados, estados de fin de tarea no verificados. |
| compounding-value | Ejecutada | VAL-01; capacidades descritas en README/Chats, persistencia general no auditada. |
| retention-experiments | Ejecutada | EXP-01 y EXP-02 propuestos tras integrar el diagnóstico; no ejecutados. |

## 13. Resultados y aprendizajes
No hay experimentos ejecutados ni resultados medidos.

## 14. Cambios de decisiones y notas de la persona
Se mantiene DEC-01 como foco de análisis provisional. No hay decisiones anteriores sustituidas.

## 15. Live UI inspection, 2026-11-21

### Scope and method

The user authorized observation of the instance on port 5180. The localhost origin showed a password gate. The inspection used the same port through the already authenticated origin present in the user's browser. No password, token, or authentication setting was read or changed. Firefox automation was unavailable because its local listener was not running; the built-in browser was available and used instead.

This was an expert walkthrough of an existing, populated profile, not a study with new or returning users. Navigated to a new-session draft, selected its workspace, opened an already-open project session, inspected Changes and an existing Walkthrough, and searched the workspace's Sessions list. No prompt, review generation, regeneration, commit, or project-setting save was submitted. The inspection tab was closed; the user's original tab was left open.

Desktop captures were taken at 1383x1277 and 1440x900. A narrow 390x844 viewport was also inspected. This retained the desktop shell, so it does not establish native mobile or dedicated mobile-shell behavior. The deployed build's exact commit was not established; local source was consulted only to corroborate specific behaviors.

### Evidence references

These paths are relative to the repository. Screenshots contain the existing profile; they are local evidence and have not been published.

- E-01: `.openchamber/screenshots/retention-first-task-composer-2026-11-21T11-00-13-769.jpg`, new-session composer.
- E-02: `.openchamber/screenshots/retention-review-surface-2026-11-21T11-00-39-740.jpg`, Changes beside an older conversation.
- E-03: `.openchamber/screenshots/retention-return-search-2026-11-21T11-01-20-435.jpg`, workspace Sessions search.
- E-04: `.openchamber/screenshots/retention-narrow-desktop-2026-11-21T11-01-38-145.jpg`, desktop shell at narrow width.
- E-05: `.openchamber/screenshots/retention-walkthrough-staleness-2026-11-21T11-02-10-867.jpg`, stale Walkthrough warning and explicit All uncommitted scope.

### Findings and revised recommendations

**ACT-02, OBSERVED, maintain and test existing starters.** The empty composer already asks what the person wants to work on, provides workspace and folder selectors, shows the selected model and agent, and offers Explore the codebase, Catch me up, Weigh my options, Craft a Goal, Schedule a Task, Debug an issue, and Review my changes. E-01. Workspace search and keyboard selection worked. This supersedes any interpretation of ACT-01 that assumes first-use guidance is absent. Do not add another tutorial or starter panel on this evidence alone. First test whether people understand the existing choices and scope before sending. Installation, initial provider setup, starter execution, and first-task completion remain untested.

**VAL-02, OBSERVED, build on existing return support.** The workspace Sessions tab already has title search, folder filters, dates and pagination. The initial view displayed Page 1 of 11. Searching a known title reduced the list to a matching row; selecting that already-open row returned to the conversation. E-03. The conversation also displayed a Recap above the composer, and answer actions included Continue from this answer and Pin into context. Current source corroborates title-only search and ten-row pagination in `packages/ui/src/components/session/workspaces/WorkspaceFolderHistory.tsx:82-90`, row fields at lines 144-149, and conditional recap visibility in `packages/ui/src/hooks/useSessionAssist.ts:21-50`. These observations replace the assumption that return requires reconstructing everything from raw history.

**VAL-03, OBSERVED / HYPOTHESIS, make existing recaps useful before reopening.** One inspected session retained a title about scheduled-task workspace lists while its recent conversation and recap concerned a release. This is an observed mismatch in one existing conversation, not proof of a title-generation defect. The workspace list renders title, activity, folder, archive status when applicable, and date; no recap was visible in the inspected list. A person who remembers the latest topic rather than the title may have difficulty finding it. Proposal: test an optional preview of the existing fresh recap in the history list, or make renaming easier to discover. Avoid automatic retitling of user-authored names. Check whether users can find a task by its latest outcome without opening multiple chats. Extra text may reduce scan speed, so compare against the current compact rows.

**ENG-03, OBSERVED / HYPOTHESIS, explain review scope at the handoff.** Opening Changes from an older conversation displayed current working-tree edits, including this retention document created today. The visible panel heading was Changed: 89 at capture time. The adjacent conversation concerned earlier work. Walkthrough explicitly displayed All uncommitted and warned that the code changed after review, with five outdated steps and per-step warnings. E-02 and E-05. These warnings should be preserved. There is no evidence that these current edits were made by the selected conversation. Proposal: make the scope and freshness equally clear where a person enters Changes, and distinguish repository changes from session-attributed changes only when authoritative attribution exists. Test whether a person can correctly answer which repository, comparison, and time/state the displayed diff represents. Do not introduce session attribution based on heuristics or regenerate anything automatically.

**UI-01, OBSERVED, narrow desktop usability issue.** At 390x844 with sidebar and Changes open, the sidebar consumed about 280 CSS px and the conversation/composer became effectively unreadable; controls extended past the viewport. E-04 and browser element bounds. The same tab was restored to desktop width afterwards. This supports testing panel collapse for a narrow desktop window, but not a claim that the dedicated mobile app has the same defect. No fix was attempted. ResizeObserver errors appeared after resizing; their cause and impact were not diagnosed.

### Priority after observation

1. ENG-03: clarify review scope and freshness using the existing Changes and Walkthrough controls. This is closest to the promised outcome of a reviewed change.
2. VAL-03: test whether surfacing an existing recap helps people identify a conversation whose topic evolved. Reuse current context instead of adding a separate memory system.
3. ACT-02: observe someone attempting a bounded first task with the existing starters before adding onboarding.
4. UI-01: reproduce the narrow desktop layout in a normal browser/window and verify the intended responsive behavior before deciding a layout change.

All proposals remain hypotheses about user benefit. No retention improvement, completion rate, or causal effect has been measured. EXP-01 and EXP-02 remain proposed and unexecuted; this expert walkthrough does not count as either user experiment.

### Coverage and limitations

Overall UI verdict: PENDIENTE_DE_VERIFICACION for the full first-task and return journey. Navigation observations are complete for the listed scope, while task execution and user understanding remain untested.

- Hierarchy and decisions: partially inspected in composer, workspace history, Changes, and Walkthrough.
- Readability/accessibility: visual inspection and one keyboard workspace selection only. Contrast, screen readers, full focus order, 320 px reflow and text zoom were not audited.
- System consistency: partial visual inspection, no redesign proposed.
- Visual content robustness: no image/content matrix tested; unrelated to this bounded task walkthrough.
- Truth and data: review-scope and staleness labels inspected. Historical assistant claims were not independently verified.
- Interaction: draft navigation, workspace selection, title search and reopening an already-open session verified. Sending, generation, permissions, errors during work, and completion were not exercised.
- Adaptation: desktop and narrow desktop inspected; dedicated mobile, installation, clean profile and cross-device persistence unverified.

Only this document was edited. Its pre-existing untracked content from the prior retention analysis was preserved, with the evidence-scope line clarified and this section appended. No application source changed; application test suites and security/code reviewers were not run for this observational documentation update.
