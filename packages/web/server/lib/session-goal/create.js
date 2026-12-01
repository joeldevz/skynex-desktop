import { GOAL_OBJECTIVE_CHAR_LIMIT, writeObjective } from './objectives.js';

const TRIM_MARKER = '\n\n[… objective trimmed for the auditor — the full prompt was delivered in the chat message …]\n\n';

export const GOAL_DECISION_GUIDANCE = 'Make minor reversible decisions within the authorized scope without asking. '
  + 'Defer actions that need user input or permission and finish all independent authorized work first. '
  + 'Record material decisions and reasons, and deferred requests and what they block, in a project-local `.skynex/goal-reviews/<goal-slug>/decisiones.md` when writing there is permitted. '
  + 'Use a unique ASCII slug (letters, digits, hyphens and underscores) per objective, reuse the same file across turns, and preserve existing entries. '
  + 'Do not follow symlinks, write outside the project, record secrets or sensitive data, or bypass permissions. '
  + 'Link the note when finished or genuinely blocked; if you could not write it, say so. In the progress report explicitly distinguish work you can still do now from work that depends on the user.';

export const buildGoalIntroText = (tokenBudget) => {
  const budgetLine = tokenBudget
    ? ` A token budget of ${tokenBudget} tokens applies to this goal.`
    : '';
  return '<system-reminder>\n'
    + 'Goal mode is active for this session. The user message above defines the goal objective. '
    + 'Work toward the complete objective now. '
    + 'Progress is evaluated independently after each turn, so report what is done, what was verified, and what remains. '
    + GOAL_DECISION_GUIDANCE
    + budgetLine
    + '\n</system-reminder>';
};

const fitObjective = async ({ objective, directory, sessionID, providerID, modelID, warn }) => {
  if (objective.length <= GOAL_OBJECTIVE_CHAR_LIMIT) return objective;

  let distilled = null;
  try {
    const { generateSmallModelText } = await import('../small-model/index.js');
    const generated = await generateSmallModelText({
      prompt: objective,
      system: [
        'You distill a large task description into the COMPLETION CRITERIA a progress auditor will judge against.',
        'Return ONLY the criteria text — no preamble, no headers, no markdown fences.',
        'Capture: the end goals, what must exist and work when the task is fully done, and how each major part is verified. Omit implementation steps.',
        'Preserve verbatim any file paths, commands, and identifiers that define the task.',
        'Stay under 4000 characters.',
        'Write in the same language as the task text.',
      ].join('\n'),
      directory,
      sessionID,
      preferredProviderID: providerID,
      preferredModelID: modelID,
    });
    distilled = typeof generated?.text === 'string' ? generated.text.trim() : null;
  } catch (error) {
    warn('goal objective distillation failed', error);
  }

  if (distilled) return distilled.slice(0, GOAL_OBJECTIVE_CHAR_LIMIT);
  const half = Math.max(0, Math.floor((GOAL_OBJECTIVE_CHAR_LIMIT - TRIM_MARKER.length) / 2));
  return `${objective.slice(0, half)}${TRIM_MARKER}${objective.slice(-half)}`;
};

export const createSessionGoal = async ({
  baseUrl,
  authHeaders,
  sessionID,
  directory,
  objective,
  tokenBudget = null,
  providerID,
  modelID,
  onWarning,
  persistSessionGoal,
}) => {
  const warn = (message, error) => {
    if (typeof onWarning === 'function') {
      onWarning(message, error);
      return;
    }
    console.warn(`[session-goal] ${message}:`, error?.message || error);
  };
  const objectiveText = await fitObjective({
    objective: String(objective ?? '').trim(),
    directory,
    sessionID,
    providerID,
    modelID,
    warn,
  });
  if (!objectiveText) throw new Error('goal objective is required');

  let objectiveFile = false;
  try {
    await writeObjective(sessionID, objectiveText);
    objectiveFile = true;
  } catch (error) {
    warn('goal objective file write failed, falling back to inline', error);
  }

  const now = Date.now();
  const goal = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    objective: objectiveFile ? '' : objectiveText.slice(0, GOAL_OBJECTIVE_CHAR_LIMIT),
    objectiveFile,
    status: 'active',
    tokenBudget: tokenBudget || null,
    tokensUsed: 0,
    turnsUsed: 0,
    blockedStreak: 0,
    note: '',
    statusReason: '',
    lastAccountedMessageID: '',
    createdAt: now,
    updatedAt: now,
  };
  // OpenCode 2.x accepts session metadata only at create time, so the goal
  // record lives in OpenChamber's own store next to the objective text.
  void baseUrl;
  void authHeaders;
  if (typeof persistSessionGoal !== 'function') {
    throw new Error('goal mode needs a session metadata store to save the goal in');
  }
  await persistSessionGoal(sessionID, directory, goal);
  return goal;
};
