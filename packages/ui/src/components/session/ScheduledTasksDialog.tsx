import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui';
import { Icon } from "@/components/icon/Icon";
import { Spinner } from "@/components/ui/spinner";
import type { IconName } from "@/components/icon/icons";
import { useUIStore } from '@/stores/useUIStore';
import { formatTimeForPreference } from '@/lib/timeFormat';
import type { TimeFormatPreference } from '@/stores/useUIStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useProjectsInSidebarOrder } from '@/components/session/sidebar/list/useProjectsInSidebarOrder';
import { useSessionUIStore } from '@/sync/session-ui-store';
import { useDirectoryStore } from '@/stores/useDirectoryStore';
import { refreshGlobalSessions, useGlobalSessionsStore } from '@/stores/useGlobalSessionsStore';
import { subscribeOpenchamberEvents } from '@/lib/openchamberEvents';
import { openSessionFromRoute } from '@/lib/router/openSessionFromRoute';
import { cn, formatDirectoryName } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import type { ProjectEntry } from '@/lib/api/types';
import {
  deleteScheduledTask,
  deleteScheduledTaskLoopFile,
  fetchScheduledTasks,
  runScheduledTaskNow,
  ScheduledTaskBusyError,
  setLoopScheduledTaskEnabled,
  upsertScheduledTask,
  type ScheduledTask,
  type ScheduledTaskStatus,
} from '@/lib/scheduledTasksApi';
import { ScheduledTaskEditorDialog } from './ScheduledTaskEditorDialog';
import { canonicalizeTimezone } from '@/lib/timezones';
import { getModelDisplayName } from '@/lib/modelDisplay';
import { agentLabel } from '@/lib/agentLabel';
import { useAgentColors } from '@/hooks/useAgentColors';
import { ProviderLogo } from '@/components/ui/ProviderLogo';
import { useConfigStore } from '@/stores/useConfigStore';
import { useFilesViewTabsStore } from '@/stores/useFilesViewTabsStore';
import { CHAT_DRAFT_PROJECT_ID } from '@/lib/chatDirectories';
import { isVSCodeRuntime } from '@/lib/desktop';
import { createTaskRequestGate, mayCommitTaskList, mayEndTaskLoad } from './scheduledTasksRequests';
import { useWorkspacesStore } from '@/stores/useWorkspacesStore';
import { formatWorkspaceLabel } from '@/lib/workspaces/display-name';

const scheduleTimes = (task: ScheduledTask): string[] => {
  const raw = Array.isArray(task.schedule.times)
    ? task.schedule.times
    : (task.schedule.time ? [task.schedule.time] : []);
  const valid = raw.filter((value) => typeof value === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(value));
  return Array.from(new Set(valid)).sort((a, b) => a.localeCompare(b));
};

/**
 * What a task runs with, drawn the way the composer shows it: the provider's
 * logo before the model name, then the variant, then the agent with the
 * composer's agent icon in that agent's colour. Tasks that follow the session
 * defaults say so instead.
 */
const TaskModelLine: React.FC<{ task: ScheduledTask }> = ({ task }) => {
  const { t } = useI18n();
  const getAgentColor = useAgentColors();
  const agents = useConfigStore((state) => state.agents);
  const { providerID, modelID, variant, agent, useDefaults } = task.execution;
  if (useDefaults || !providerID || !modelID) {
    return <span className="truncate">{t('sessions.scheduledTasks.dialog.usesDefaults')}</span>;
  }
  const agentName = agent?.trim();
  const knownAgent = agentName ? agents.find((entry) => entry.name === agentName) : undefined;
  return (
    <>
      <ProviderLogo providerId={providerID} alt={providerID} className="h-3 w-3 shrink-0" />
      <span className="min-w-0 truncate">
        {[getModelDisplayName(null, modelID), variant?.trim()].filter(Boolean).join(' · ')}
      </span>
      {agentName ? (
        <>
          <span aria-hidden="true">·</span>
          <Icon name="ai-agent" className="h-3 w-3 shrink-0" style={{ color: getAgentColor(agentName).color }} />
          <span className="shrink-0 truncate" style={{ color: getAgentColor(agentName).color }}>
            {agentLabel(knownAgent ?? { name: agentName, displayName: '' })}
          </span>
        </>
      ) : null}
    </>
  );
};

const formatSchedule = (task: ScheduledTask, t: ReturnType<typeof useI18n>['t']): string => {
  const timesLabel = scheduleTimes(task).join(', ') || '--:--';
  const formatWeekday = (value: number) => {
    if (value === 0) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.sun');
    if (value === 1) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.mon');
    if (value === 2) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.tue');
    if (value === 3) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.wed');
    if (value === 4) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.thu');
    if (value === 5) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.fri');
    if (value === 6) return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.sat');
    return t('sessions.scheduledTasks.dialog.schedule.weekdayShort.unknown');
  };
  if (task.schedule.kind === 'daily') {
    if (task.schedule.timezone) {
      return t('sessions.scheduledTasks.dialog.schedule.dailyWithTimezone', {
        time: timesLabel,
        timezone: canonicalizeTimezone(task.schedule.timezone),
      });
    }
    return t('sessions.scheduledTasks.dialog.schedule.daily', { time: timesLabel });
  }
  if (task.schedule.kind === 'weekly') {
    const days = Array.isArray(task.schedule.weekdays)
      ? task.schedule.weekdays.map((value) => formatWeekday(value)).join(', ')
      : '';
    if (task.schedule.timezone) {
      return t('sessions.scheduledTasks.dialog.schedule.weeklyWithTimezone', {
        days,
        time: timesLabel,
        timezone: canonicalizeTimezone(task.schedule.timezone),
      });
    }
    return t('sessions.scheduledTasks.dialog.schedule.weekly', { days, time: timesLabel });
  }
  if (task.schedule.kind === 'once') {
    const date = typeof task.schedule.date === 'string' && task.schedule.date.trim().length > 0
      ? task.schedule.date
      : t('sessions.scheduledTasks.dialog.schedule.unknownDate');
    const time = typeof task.schedule.time === 'string' && task.schedule.time.trim().length > 0
      ? task.schedule.time
      : '--:--';
    if (task.schedule.timezone) {
      return t('sessions.scheduledTasks.dialog.schedule.onceWithTimezone', {
        date,
        time,
        timezone: canonicalizeTimezone(task.schedule.timezone),
      });
    }
    return t('sessions.scheduledTasks.dialog.schedule.once', { date, time });
  }
  if (task.schedule.timezone) {
    return t('sessions.scheduledTasks.dialog.schedule.cronWithTimezone', {
      cron: task.schedule.cron || '',
      timezone: canonicalizeTimezone(task.schedule.timezone),
    });
  }
  return t('sessions.scheduledTasks.dialog.schedule.cron', { cron: task.schedule.cron || '' });
};

const formatClockTime = (value: number | undefined, timeFormatPreference: TimeFormatPreference): string => {
  if (!value || !Number.isFinite(value)) {
    return '';
  }
  return formatTimeForPreference(value, timeFormatPreference);
};

const formatRelativeTime = (value: number | undefined, t: ReturnType<typeof useI18n>['t']): string => {
  if (!value || !Number.isFinite(value)) {
    return '';
  }
  const diff = value - Date.now();
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const future = diff >= 0;
  if (abs < minute) {
    return future ? t('sessions.scheduledTasks.dialog.relativeTime.inLessThanOneMinute') : t('sessions.scheduledTasks.dialog.relativeTime.justNow');
  }
  if (abs < hour) {
    const m = Math.round(abs / minute);
    return future
      ? t('sessions.scheduledTasks.dialog.relativeTime.inMinutes', { count: m })
      : t('sessions.scheduledTasks.dialog.relativeTime.minutesAgo', { count: m });
  }
  if (abs < day) {
    const h = Math.floor(abs / hour);
    const m = Math.round((abs % hour) / minute);
    const body = m > 0 ? `${h}h ${m}m` : `${h}h`;
    return future
      ? t('sessions.scheduledTasks.dialog.relativeTime.inDuration', { duration: body })
      : t('sessions.scheduledTasks.dialog.relativeTime.durationAgo', { duration: body });
  }
  const d = Math.floor(abs / day);
  const h = Math.round((abs % day) / hour);
  const body = h > 0 ? `${d}d ${h}h` : `${d}d`;
  return future
    ? t('sessions.scheduledTasks.dialog.relativeTime.inDuration', { duration: body })
    : t('sessions.scheduledTasks.dialog.relativeTime.durationAgo', { duration: body });
};

type StatusTone = 'success' | 'error' | 'warning' | 'muted';

type TaskStatusMeta = { tone: StatusTone; Icon: IconName; spin?: boolean };
const STATUS_META = {
  success: { tone: 'success', Icon: 'checkbox-circle' },
  error: { tone: 'error', Icon: 'error-warning' },
  running: { tone: 'warning', Icon: 'loader-4', spin: true },
  idle: { tone: 'muted', Icon: 'pulse' },
  queued: { tone: 'warning', Icon: 'pulse' },
  sent: { tone: 'success', Icon: 'checkbox-circle' },
  skipped: { tone: 'muted', Icon: 'pulse' },
  failed: { tone: 'error', Icon: 'error-warning' },
  cancelled: { tone: 'muted', Icon: 'pulse' },
} satisfies Record<ScheduledTaskStatus, TaskStatusMeta>;

const TaskTargetLine: React.FC<{ sessionId: string }> = ({ sessionId }) => {
  const { t } = useI18n();
  const session = useGlobalSessionsStore((state) => state.entityById.get(sessionId));
  return <p className="truncate typography-meta text-muted-foreground">{t('sessions.scheduledTasks.editor.targetSession')}: {session?.title || sessionId}</p>;
};

const TaskWorkspaceTargetLine: React.FC<{ target: NonNullable<ScheduledTask['target']> }> = ({ target }) => {
  const { t } = useI18n();
  const workspaces = useWorkspacesStore((state) => state.catalog.workspaces);
  if (target.kind === 'chats') return <p className="truncate typography-meta text-muted-foreground">{t('sessions.scheduledTasks.editor.destination.chats')}</p>;
  const workspace = workspaces.find((entry) => entry.id === target.workspaceId);
  if (!workspace) return <p className="truncate typography-meta text-destructive">{t('sessions.scheduledTasks.editor.destination.missingWorkspace')}</p>;
  const folder = workspace?.folders.find((entry) => entry.id === target.folderId);
  const folderLabel = target.folderId
    ? folder
      ? formatWorkspaceLabel(folder.path.replace(/\\+$/, '').split(/[\\/]/).at(-1) || folder.path)
      : t('sessions.scheduledTasks.editor.destination.missingFolder')
    : t('sessions.scheduledTasks.editor.destination.allFolders');
  return <p className={cn('truncate typography-meta', target.folderId && !folder ? 'text-destructive' : 'text-muted-foreground')}>{formatWorkspaceLabel(workspace.name)} · {folderLabel}</p>;
};

// Next to "Paused" on a repository loop that waits for the user: the icon
// says why, the sentence is its title. A loop the user paused has none.
const LoopApprovalMark: React.FC<{ reason: NonNullable<ScheduledTask['loopApproval']> }> = ({ reason }) => {
  const { t } = useI18n();
  const label = reason === 'outdated'
    ? t('sessions.scheduledTasks.dialog.loopFile.changedSinceEnabled')
    : t('sessions.scheduledTasks.dialog.loopFile.enableOnThisComputer');
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex text-muted-foreground/70">
      <Icon name={reason === 'outdated' ? 'file-edit' : 'git-branch'} className="h-3.5 w-3.5" />
    </span>
  );
};

const toneStyle = (tone: StatusTone): React.CSSProperties => {
  if (tone === 'muted') {
    return {};
  }
  return {
    color: `var(--status-${tone}-text)`,
    backgroundColor: `var(--status-${tone}-background)`,
  };
};

/** Why the page is being left: a started session or a loop file to edit
 *  takes over the screen, and each shell decides how to get there. */
export type ScheduledTasksLeaveReason = 'session' | 'file';

/**
 * The scheduled tasks page. `page` is the desktop surface that replaces the
 * chat area (scope list at the left, tasks at the right); `mobile` is the
 * single-column body of the mobile shell's fullscreen surface.
 */
export function ScheduledTasksView({ layout, onLeave }: {
  layout: 'page' | 'mobile';
  onLeave: (reason: ScheduledTasksLeaveReason) => void;
}) {
  const { t } = useI18n();
  const timeFormatPreference = useUIStore((state) => state.timeFormatPreference);
  const storedProjects = useProjectsStore((state) => state.projects);
  const projects = useProjectsInSidebarOrder(storedProjects);
  const homeDirectory = useDirectoryStore((state) => state.homeDirectory);
  const workspaces = useWorkspacesStore((state) => state.catalog.workspaces);
  const selectedWorkspaceId = useWorkspacesStore((state) => state.selectedWorkspaceId);
  // Chats are scheduled like a project; each run starts a new chat. VS Code
  // has no chats, so the entry exists everywhere else.
  const chatsAvailable = !isVSCodeRuntime();

  type ScheduledTaskListScope = { key: string; ownerId: string; kind: 'chats' | 'workspace' | 'folder' | 'legacyProject'; workspaceId?: string; folderId?: string; project?: ProjectEntry };
  const scopes = React.useMemo<ScheduledTaskListScope[]>(() => [
    ...(chatsAvailable ? [{ key: 'chats', ownerId: CHAT_DRAFT_PROJECT_ID, kind: 'chats' as const }] : []),
    ...workspaces.flatMap((workspace) => [
      { key: `workspace:${encodeURIComponent(workspace.id)}`, ownerId: CHAT_DRAFT_PROJECT_ID, kind: 'workspace' as const, workspaceId: workspace.id },
      ...workspace.folders.map((folder) => ({ key: `folder:${encodeURIComponent(workspace.id)}:${encodeURIComponent(folder.id)}`, ownerId: CHAT_DRAFT_PROJECT_ID, kind: 'folder' as const, workspaceId: workspace.id, folderId: folder.id })),
    ]),
    ...projects.map((project) => ({ key: `legacy:${encodeURIComponent(project.id)}`, ownerId: project.id, kind: 'legacyProject' as const, project })),
  ], [chatsAvailable, workspaces, projects]);
  const [selectedScopeKey, setSelectedScopeKey] = React.useState<string>('chats');
  const [folderDisclosure, setFolderDisclosure] = React.useState(() => new Map<string, boolean>());
  // Ownership of the task flow lives in refs, decided in one place:
  // - `selectedProjectRef` mirrors the selection the moment it changes, so an
  //   async continuation can compare against it without waiting for a render;
  // - `listOwnerRef` is the project whose tasks the visible list holds — task
  //   actions name it instead of re-deriving the project from the selection;
  // - `taskRequestGate` numbers fetches per project, so a slow older response
  //   cannot overwrite a newer one (`scheduledTasksRequests.ts`).
  const selectedScopeRef = React.useRef<string>('chats');
  const initializedScopeRef = React.useRef(false);
  const listOwnerRef = React.useRef<string>('');
  const [taskRequestGate] = React.useState(createTaskRequestGate);
  const editorOwnerRef = React.useRef<string>('');
  const [tasks, setTasks] = React.useState<ScheduledTask[]>([]);
  // Start in loading state so the first frame after open shows the spinner,
  // not an empty/select-project flash before the fetch effect runs.
  const [loading, setLoading] = React.useState(true);
  const [failedScopeKey, setFailedScopeKey] = React.useState<string | null>(null);
  const foregroundLoadRef = React.useRef<string | null>(null);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editorTask, setEditorTask] = React.useState<ScheduledTask | null>(null);
  const [mutatingTaskID, setMutatingTaskID] = React.useState<string | null>(null);
  const selectedScope = scopes.find((scope) => scope.key === selectedScopeKey) ?? scopes[0];
  const selectScope = React.useCallback((nextKey: string) => {
    selectedScopeRef.current = nextKey;
    setSelectedScopeKey(nextKey);
  }, []);

  // The only writer of the task list. It refuses a list that does not belong
  // to the scope on screen: a project change is the selection's to answer,
  // and a slow fetch for an earlier project has no say over this view.
  const commitTaskList = React.useCallback((key: string, ownerId: string, nextTasks: ScheduledTask[]) => {
    if (!mayCommitTaskList(key, selectedScopeRef.current)) {
      return;
    }
    listOwnerRef.current = ownerId;
    setTasks(nextTasks);
  }, []);

  const reloadTasks = React.useCallback(async (scope: ScheduledTaskListScope, options?: { silent?: boolean }) => {
    // A newer request for the same project supersedes an older one; a
    // request for another project is answered by the selection, since
    // commitTaskList refuses anything that is not on screen.
    if (!scope) {
      commitTaskList('', '', []);
      setLoading(false);
      return;
    }
    const request = taskRequestGate.begin(scope.key);
    if (!options?.silent) {
      foregroundLoadRef.current = scope.key;
      setLoading(true);
    }
    try {
      const fetched = await fetchScheduledTasks(scope.ownerId);
      if (!taskRequestGate.isLatest(scope.key, request)) {
        return; // A newer fetch for this project owns the list; drop this one.
      }
      const nextTasks = fetched.filter((task) => scope.kind === 'chats'
        ? task.target?.kind === 'chats' || task.target === undefined
        : scope.kind === 'workspace' ? task.target?.kind === 'workspace' && task.target.workspaceId === scope.workspaceId
          : scope.kind === 'folder' ? task.target?.kind === 'workspace' && task.target.workspaceId === scope.workspaceId && task.target.folderId === scope.folderId
            : true);
      nextTasks.sort((a, b) => {
        if (a.enabled !== b.enabled) {
          return a.enabled ? -1 : 1;
        }
        const byName = a.name.localeCompare(b.name);
        if (byName !== 0) {
          return byName;
        }
        return (a.state?.nextRunAt || Number.MAX_SAFE_INTEGER) - (b.state?.nextRunAt || Number.MAX_SAFE_INTEGER);
      });
      if (scope.key === selectedScopeRef.current) setFailedScopeKey(null);
      commitTaskList(scope.key, scope.ownerId, nextTasks);
    } catch (error) {
      if (!mayEndTaskLoad(taskRequestGate, scope.key, request, selectedScopeRef.current)) {
        return;
      }
      toast.error(error instanceof Error ? error.message : t('sessions.scheduledTasks.dialog.toast.loadFailed'));
      if (foregroundLoadRef.current === scope.key) {
        setFailedScopeKey(scope.key);
        commitTaskList(scope.key, scope.ownerId, []);
      }
    } finally {
      // The latest load for the scope on screen decides the spinner, silent
      // or not. A response for another scope is refused by commitTaskList
      // and must not clear the new selection's pending load either.
      if (mayEndTaskLoad(taskRequestGate, scope.key, request, selectedScopeRef.current)) {
        foregroundLoadRef.current = null;
        setLoading(false);
      }
    }
  }, [commitTaskList, taskRequestGate, t]);

  // Keyed on the stored list: a "Recent" reorder must not reset the chosen scope.
  React.useEffect(() => {
    void useWorkspacesStore.getState().load();
  }, []);
  React.useEffect(() => {
    if (!scopes.length) return;
    const preferred = (selectedWorkspaceId && scopes.find((scope) => scope.kind === 'workspace' && scope.workspaceId === selectedWorkspaceId))
      || scopes.find((scope) => scope.kind === 'workspace')
      || scopes.find((scope) => scope.kind === 'chats')
      || scopes[0];
    if (!initializedScopeRef.current || !scopes.some((scope) => scope.key === selectedScopeRef.current)) {
      initializedScopeRef.current = true;
      selectScope(preferred.key);
      void reloadTasks(preferred);
    }
  }, [scopes, selectedWorkspaceId, reloadTasks, selectScope]);

  React.useEffect(() => {
    let timeoutID: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeOpenchamberEvents((event) => {
      if (event.type !== 'scheduled-task-ran') {
        return;
      }
      if (event.projectId !== listOwnerRef.current) {
        return;
      }
      if (timeoutID) {
        clearTimeout(timeoutID);
      }
      timeoutID = setTimeout(() => {
        const currentScope = scopes.find((scope) => scope.key === selectedScopeRef.current);
        if (currentScope) void reloadTasks(currentScope, { silent: true });
      }, 400);
    });
    return () => {
      if (timeoutID) {
        clearTimeout(timeoutID);
      }
      unsubscribe();
    };
  }, [scopes, reloadTasks]);

  const handleSaveTask = React.useCallback(async (taskDraft: Partial<ScheduledTask>) => {
    // An existing task belongs to the scope whose list displayed it; a draft
    // without an id is created in the selected scope. Acting on the owner
    // keeps a scope switch made while the editor was open from misfiling a
    // task into the other project.
    const target = taskDraft.target;
    const destinationProjectID = target ? CHAT_DRAFT_PROJECT_ID : '';
    const projectID = (taskDraft.id ? editorOwnerRef.current : '') || destinationProjectID || selectedScope?.ownerId;
    if (!projectID) {
      throw new Error(t('sessions.scheduledTasks.dialog.error.chooseProjectFirst'));
    }
    await upsertScheduledTask(projectID, taskDraft);
    // Refresh what is on screen: normally the scope that was just saved; if
    // the user switched while the editor was open, the newer scope's list is
    // what the view belongs to and it must stay consistent.
    const refreshScope = target
      ? target.kind === 'chats'
        ? scopes.find((scope) => scope.kind === 'chats')
        : scopes.find((scope) => scope.kind === 'folder' && scope.workspaceId === target.workspaceId && scope.folderId === (target.kind === 'workspace' ? target.folderId : undefined))
          ?? scopes.find((scope) => scope.kind === 'workspace' && scope.workspaceId === (target.kind === 'workspace' ? target.workspaceId : ''))
      : scopes.find((scope) => scope.ownerId === projectID && scope.kind === 'legacyProject') ?? selectedScope;
    if (refreshScope) {
      selectScope(refreshScope.key);
      await reloadTasks(refreshScope);
    }
    toast.success(t('sessions.scheduledTasks.dialog.toast.saved'));
  }, [selectedScope, scopes, reloadTasks, selectScope, t]);

  const handleToggleEnabled = React.useCallback(async (task: ScheduledTask, enabled: boolean) => {
    // The row's own project decides where the mutation lands: a task shown
    // under a scope belongs to that scope, even if the user has already
    // switched and the selection now names another project.
    const projectID = listOwnerRef.current;
    if (!projectID) {
      return;
    }
    setMutatingTaskID(task.id);
    // The reload brings the reason back if the server keeps the loop paused.
    setTasks((prev) => prev.map((item) => (item.id === task.id ? { ...item, enabled, loopApproval: undefined } : item)));
    try {
      if (task.loopFile) {
        await setLoopScheduledTaskEnabled(projectID, task.id, enabled);
      } else {
        await upsertScheduledTask(projectID, { ...task, enabled });
      }
      const ownerScope = scopes.find((scope) => scope.key === selectedScopeRef.current);
      if (ownerScope) await reloadTasks(ownerScope, { silent: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('sessions.scheduledTasks.dialog.toast.updateFailed'));
      const ownerScope = scopes.find((scope) => scope.key === selectedScopeRef.current);
      if (ownerScope) await reloadTasks(ownerScope, { silent: true });
    } finally {
      setMutatingTaskID(null);
    }
  }, [reloadTasks, scopes, t]);

  const handleDeleteTask = React.useCallback(async (task: ScheduledTask) => {
    const projectID = listOwnerRef.current;
    if (!projectID) {
      return;
    }
    const confirmed = window.confirm(task.loopFile
      ? t('sessions.scheduledTasks.dialog.confirm.deleteLoopFile', { taskName: task.name })
      : t('sessions.scheduledTasks.dialog.confirm.deleteTask', { taskName: task.name }));
    if (!confirmed) {
      return;
    }

    setMutatingTaskID(task.id);
    try {
      if (task.loopFile) {
        await deleteScheduledTaskLoopFile(projectID, task.id);
      } else {
        await deleteScheduledTask(projectID, task.id);
      }
      const ownerScope = scopes.find((scope) => scope.key === selectedScopeRef.current);
      if (ownerScope) await reloadTasks(ownerScope, { silent: true });
      toast.success(t('sessions.scheduledTasks.dialog.toast.deleted'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('sessions.scheduledTasks.dialog.toast.deleteFailed'));
    } finally {
      setMutatingTaskID(null);
    }
  }, [reloadTasks, scopes, t]);

  const handleEditTask = React.useCallback((task: ScheduledTask) => {
    if (!task.loopFile) {
      setEditorTask(task);
      // The editor saves into the task's own project, captured now, later
      // switches of the selected scope must not redirect the save.
      editorOwnerRef.current = listOwnerRef.current;
      setEditorOpen(true);
      return;
    }
    const ownerProject = projects.find((project) => project.id === listOwnerRef.current);
    if (!ownerProject?.path) {
      return;
    }
    useFilesViewTabsStore.getState().setSelectedPath(ownerProject.path, task.loopFile, { allowOutsideRoot: true });
    useUIStore.getState().openContextFile(ownerProject.path, task.loopFile);
    onLeave('file');
  }, [projects, onLeave]);

  // The session of the task's latest run; a run records it as soon as it
  // creates the session, so a running or failed run has one too. The session
  // owns its directory: one in a linked worktree must not open on the
  // project root, so the session's own record decides, not the selection.
  const openLastRunSession = React.useCallback((task: ScheduledTask) => {
    const sessionId = task.state?.lastSessionId;
    if (!sessionId) return;
    void openSessionFromRoute(sessionId);
    // A run can create its session after the global list last loaded; that
    // list cannot name the folder until it is fetched again.
    if (!useGlobalSessionsStore.getState().entityById.has(sessionId)) {
      void refreshGlobalSessions().then(() => openSessionFromRoute(sessionId));
    }
    onLeave('session');
  }, [onLeave]);

  const handleRunNow = React.useCallback(async (task: ScheduledTask) => {
    // Like every mutation here, the run belongs to the task's own project,
    // not to whatever the selection has become since the list was rendered.
    const projectID = listOwnerRef.current;
    if (!projectID) {
      return;
    }
    setMutatingTaskID(task.id);
    try {
      const { sessionId, directory, persistError } = await runScheduledTaskNow(projectID, task.id);
      const ownerScope = scopes.find((scope) => scope.ownerId === projectID && scope.key === selectedScopeRef.current);
      await Promise.all([
        ...(ownerScope ? [reloadTasks(ownerScope, { silent: true })] : []),
        refreshGlobalSessions(),
      ]);
      if (persistError) {
        toast.warning(t('sessions.scheduledTasks.dialog.toast.startedPersistWarning'));
      } else {
        toast.success(t('sessions.scheduledTasks.dialog.toast.started'));
      }
      if (sessionId) {
        // Jump straight into the started session.
        const project = projects.find((entry) => entry.id === projectID);
        useSessionUIStore.getState().setCurrentSession(sessionId, directory ?? project?.path ?? null);
        onLeave('session');
      }
    } catch (error) {
      if (error instanceof ScheduledTaskBusyError) {
        const startedAt = task.state?.lastRunAt;
        const message = error.busy === 'queued'
          ? t('sessions.scheduledTasks.dialog.toast.alreadyQueued')
          : startedAt
            ? t('sessions.scheduledTasks.dialog.toast.alreadyRunningSince', { time: formatClockTime(startedAt, timeFormatPreference) })
            : t('sessions.scheduledTasks.dialog.toast.alreadyRunning');
        toast.info(message, error.busy === 'running' && task.state?.lastSessionId
          ? { action: { label: t('sessions.scheduledTasks.dialog.actions.openSession'), onClick: () => openLastRunSession(task) } }
          : undefined);
        return;
      }
      toast.error(error instanceof Error ? error.message : t('sessions.scheduledTasks.dialog.toast.runFailed'));
    } finally {
      setMutatingTaskID(null);
    }
  }, [projects, scopes, reloadTasks, onLeave, t, timeFormatPreference, openLastRunSession]);

  const chatsLabel = (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon name="chat-4" className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
      <span className="truncate">{t('sessions.scheduledTasks.dialog.project.chats')}</span>
    </span>
  );
  const scopeLabel = (scope: ScheduledTaskListScope, includeParent = false) => {
    if (scope.kind === 'chats') return chatsLabel;
    if (scope.kind === 'legacyProject' && scope.project) return <span className="inline-flex min-w-0 items-center gap-1.5"><Icon name="folder" className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{scope.project.label?.trim() || formatDirectoryName(scope.project.path, homeDirectory || undefined)}</span></span>;
    const workspace = workspaces.find((item) => item.id === scope.workspaceId);
    if (!workspace) return null;
    const folder = workspace.folders.find((item) => item.id === scope.folderId);
    const text = scope.kind === 'folder' && folder
      ? formatWorkspaceLabel(folder.path.replace(/\\+$/, '').split(/[\\/]/).at(-1) || folder.path)
      : formatWorkspaceLabel(workspace.name);
    const label = includeParent && folder ? `${formatWorkspaceLabel(workspace.name)} · ${text}` : text;
    return <span className="inline-flex min-w-0 items-center gap-1.5"><Icon name={scope.kind === 'folder' ? 'folder' : 'stack'} className="h-3.5 w-3.5 shrink-0" /><span dir="auto" className="truncate" title={label}>{label}</span></span>;
  };
  const selectScopeAndLoad = (scope: ScheduledTaskListScope) => {
    selectScope(scope.key);
    void reloadTasks(scope);
  };
  const projectSelector = (
    <div className="flex flex-col items-start gap-1">
      <Select
        value={selectedScopeKey}
        onValueChange={(value) => {
          const scope = scopes.find((item) => item.key === value);
          if (scope) selectScopeAndLoad(scope);
        }}
      >
        <SelectTrigger aria-label={t('sessions.scheduledTasks.dialog.project.label')} className="max-w-full">
          <SelectValue>{selectedScope ? scopeLabel(selectedScope, true) : t('sessions.scheduledTasks.dialog.project.placeholder')}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {scopes.filter((scope) => scope.kind !== 'legacyProject').map((scope) => <SelectItem key={scope.key} value={scope.key} className={scope.kind === 'folder' ? 'ps-7' : undefined}>{scopeLabel(scope)}</SelectItem>)}
          {projects.length ? <SelectItem value="__legacy_heading" disabled>{t('sessions.scheduledTasks.dialog.legacyProjects')}</SelectItem> : null}
          {scopes.filter((scope) => scope.kind === 'legacyProject').map((scope) => <SelectItem key={scope.key} value={scope.key}>{scopeLabel(scope)}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  const openNewTaskEditor = () => {
    setEditorTask(null);
    editorOwnerRef.current = '';
    setEditorOpen(true);
  };

  const renderScopeButton = (scope: ScheduledTaskListScope, label: React.ReactNode) => (
    <button
      key={scope.key}
      type="button"
      onClick={() => selectScopeAndLoad(scope)}
      aria-current={selectedScopeKey === scope.key ? 'page' : undefined}
      className={cn(
        'flex w-full min-w-0 items-center rounded-md px-2 py-1.5 text-start typography-ui-label focus-visible:bg-interactive-hover focus-visible:outline-none',
        scope.kind === 'folder' && 'typography-meta',
        selectedScopeKey === scope.key
          ? 'bg-interactive-selection text-foreground'
          : 'text-muted-foreground hover:bg-interactive-hover/50 hover:text-foreground',
      )}
    >
      {label}
    </button>
  );

  const renderWorkspaceScope = (scope: ScheduledTaskListScope) => {
    const workspace = workspaces.find((entry) => entry.id === scope.workspaceId);
    if (!workspace) return null;
    const folders = scopes.filter((entry) => entry.kind === 'folder' && entry.workspaceId === workspace.id);
    if (!folders.length) return renderScopeButton(scope, scopeLabel(scope));
    const open = folderDisclosure.get(workspace.id) ?? selectedScope?.workspaceId === workspace.id;
    const label = t(open ? 'sessions.sidebar.group.collapseAria' : 'sessions.sidebar.group.expandAria', { label: formatWorkspaceLabel(workspace.name) });
    return (
      <Collapsible
        key={scope.key}
        open={open}
        onOpenChange={(next) => setFolderDisclosure((previous) => new Map(previous).set(workspace.id, next))}
      >
        <div className="flex items-center gap-0.5">
          {renderScopeButton(scope, scopeLabel(scope))}
          <CollapsibleTrigger asChild className="w-auto shrink-0 px-1.5 focus-visible:bg-interactive-hover">
            <Button variant="ghost" size="sm" aria-label={label} title={label}>
              <Icon name={open ? 'arrow-down-s' : 'arrow-right-s'} className="size-4 text-muted-foreground" />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="ms-3.5 space-y-0.5 border-s border-border/60 ps-2">
          {folders.map((folder) => renderScopeButton(folder, scopeLabel(folder)))}
        </CollapsibleContent>
      </Collapsible>
    );
  };

  const tasksList = (
    <div>
      {!selectedScope ? (
        <p className="oc-tile rounded-lg px-4 py-6 typography-meta text-muted-foreground">{t('sessions.scheduledTasks.dialog.empty.selectProject')}</p>
      ) : loading ? (
        <div role="status" className="oc-tile flex min-h-40 items-center justify-center gap-2 rounded-lg typography-meta text-muted-foreground">
          <Spinner className="size-4" /> {t('sessions.scheduledTasks.dialog.loading')}
        </div>
      ) : failedScopeKey === selectedScope.key ? (
        <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg px-4 py-6 text-center" style={toneStyle('error')}>
          <p role="alert" className="typography-ui-label">{t('sessions.scheduledTasks.dialog.toast.loadFailed')}</p>
          <Button size="sm" variant="outline" onClick={() => void reloadTasks(selectedScope)}>
            <Icon name="refresh" className="size-4" /> {t('sessions.scheduledTasks.dialog.actions.retry')}
          </Button>
        </div>
      ) : tasks.length === 0 ? (
        <div className="oc-tile flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg px-4 py-6 text-center">
          <h2 className="inline-flex items-center justify-center gap-2 typography-ui-header font-semibold">
            <Icon name="calendar-schedule" className="size-4 shrink-0 text-muted-foreground" />
            {t('sessions.scheduledTasks.dialog.empty.noTasks')}
          </h2>
          <p className="max-w-sm typography-meta text-muted-foreground">{t('sessions.scheduledTasks.dialog.empty.description')}</p>
          <Button size="sm" variant="outline" onClick={openNewTaskEditor}>
            <Icon name="add" className="size-4" /> {t('sessions.scheduledTasks.dialog.actions.newTask')}
          </Button>
        </div>
      ) : (
        <ul className="oc-tile divide-y divide-border/60 rounded-lg px-3 sm:px-4">
          {tasks.map((task) => {
            const isBusy = mutatingTaskID === task.id;
            const status = task.state?.lastStatus || 'idle';
            const meta: TaskStatusMeta = STATUS_META[status];
            const statusLabel = status === 'queued' ? t('sessions.scheduledTasks.dialog.status.queued')
              : status === 'sent' ? t('sessions.scheduledTasks.dialog.status.sent')
              : status === 'skipped' ? t('sessions.scheduledTasks.dialog.status.skipped')
              : status === 'failed' ? t('sessions.scheduledTasks.dialog.status.error')
              : status === 'cancelled' ? t('sessions.scheduledTasks.dialog.status.cancelled')
              : status === 'success'
              ? t('sessions.scheduledTasks.dialog.status.success')
              : status === 'error'
                ? t('sessions.scheduledTasks.dialog.status.error')
                : status === 'running'
                  ? t('sessions.scheduledTasks.dialog.status.running')
                  : t('sessions.scheduledTasks.dialog.status.idle');
            const scheduleLabel = formatSchedule(task, t);
            const nextAt = task.enabled ? task.state?.nextRunAt : undefined;
            const lastAt = task.state?.lastRunAt;

            return (
              <li key={task.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <h2 dir="auto" className="oc-ui-start-align typography-ui-header truncate font-semibold text-foreground" title={task.name}>
                      {task.name}
                    </h2>
                    <div className="typography-meta truncate text-muted-foreground" title={scheduleLabel}>
                      {scheduleLabel}
                    </div>
                    <div className="typography-meta flex min-w-0 items-center gap-1 text-muted-foreground" title={task.execution.useDefaults ? undefined : `${task.execution.providerID ?? ''}/${task.execution.modelID ?? ''}`}>
                      <TaskModelLine task={task} />
                    </div>
                    {task.targetSessionId ? <TaskTargetLine sessionId={task.targetSessionId} /> : null}
                    {task.target ? <TaskWorkspaceTargetLine target={task.target} /> : null}
                    {task.loopFile ? (
                      <div className="typography-meta truncate text-muted-foreground" title={task.loopFile}>
                        {t('sessions.scheduledTasks.dialog.loopFile.note', { file: task.loopFile })}
                      </div>
                    ) : null}
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <label className={cn('inline-flex cursor-pointer items-center gap-2 typography-meta font-medium', isBusy && 'cursor-not-allowed opacity-50')}>
                      <Checkbox
                        checked={task.enabled}
                        onChange={(enabled) => void handleToggleEnabled(task, enabled)}
                        ariaLabel={task.enabled
                          ? t('sessions.scheduledTasks.dialog.taskToggle.pauseAria', { taskName: task.name })
                          : t('sessions.scheduledTasks.dialog.taskToggle.enableAria', { taskName: task.name })}
                        disabled={isBusy}
                      />
                      {task.enabled ? t('sessions.scheduledTasks.dialog.taskToggle.enabled') : t('sessions.scheduledTasks.dialog.taskToggle.paused')}
                    </label>
                    {task.loopApproval ? <LoopApprovalMark reason={task.loopApproval} /> : null}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 typography-meta text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="timer" className="h-3.5 w-3.5" />
                    <span className="font-medium text-foreground">{t('sessions.scheduledTasks.dialog.nextRun.label')}</span>
                    {nextAt ? (
                      <>
                        <span className="text-foreground">{formatRelativeTime(nextAt, t)}</span>
                        <span className="text-muted-foreground/50">·</span>
                        <span>{formatClockTime(nextAt, timeFormatPreference)}</span>
                      </>
                    ) : (
                      <span>—</span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="history" className="h-3.5 w-3.5" />
                    <span className="font-medium text-foreground">{t('sessions.scheduledTasks.dialog.lastRun.label')}</span>
                    {status === 'running' ? (
                      <span
                        className="inline-flex items-center gap-1"
                        style={{ color: 'var(--status-warning)' }}
                      >
                        <Spinner className="size-3.5" />
                        {t('sessions.scheduledTasks.dialog.lastRun.runningNow')}
                      </span>
                    ) : lastAt ? (
                      <>
                        {meta.tone !== 'muted' ? (
                          <span
                            className="inline-flex items-center gap-1"
                            style={{ color: `var(--status-${meta.tone})` }}
                          >
                            {meta.spin ? <Spinner className="h-3.5 w-3.5" /> : <Icon name={meta.Icon} className="h-3.5 w-3.5" />}
                            {statusLabel}
                          </span>
                        ) : null}
                        <span className="text-muted-foreground/50">·</span>
                        <span>{formatRelativeTime(lastAt, t)}</span>
                      </>
                    ) : (
                      <span>{t('sessions.scheduledTasks.dialog.lastRun.never')}</span>
                    )}
                  </span>
                </div>

                <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5">
                    {task.state?.lastSessionId ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openLastRunSession(task)}
                        aria-label={t('sessions.scheduledTasks.dialog.actions.openSessionAria', { taskName: task.name })}
                      >
                        <Icon name="chat-1" className="h-4 w-4" /> {t('sessions.scheduledTasks.dialog.actions.openSession')}
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRunNow(task)}
                      disabled={isBusy}
                    >
                      <Icon name="play" className="h-4 w-4" /> {t('sessions.scheduledTasks.dialog.actions.runNow')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleEditTask(task)}
                      disabled={isBusy}
                      aria-label={t('sessions.scheduledTasks.dialog.actions.editAria', { taskName: task.name })}
                    >
                      <Icon name="edit-2" className="h-4 w-4" /> {t('sessions.scheduledTasks.dialog.actions.edit')}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleDeleteTask(task)}
                      disabled={isBusy}
                      aria-label={t('sessions.scheduledTasks.dialog.actions.deleteAria', { taskName: task.name })}
                    >
                      <Icon name="delete-bin" className="h-4 w-4" />
                    </Button>
                </div>
                </div>

                {task.state?.lastError ? (
                  <div
                    className="mt-2 flex items-start gap-2 rounded-md p-2 typography-meta"
                    style={toneStyle('error')}
                  >
                    <Icon name="error-warning" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{task.state.lastError}</span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const editorInitialTarget = React.useMemo(() => selectedScope?.kind === 'workspace'
    ? { kind: 'workspace' as const, workspaceId: selectedScope.workspaceId || '' }
    : selectedScope?.kind === 'folder'
      ? { kind: 'workspace' as const, workspaceId: selectedScope.workspaceId || '', folderId: selectedScope.folderId }
      : selectedScope?.kind === 'chats' ? { kind: 'chats' as const } : { kind: 'legacy' as const }, [selectedScope]);

  const newTaskButton = (
    <Button className="shrink-0" size="sm" onClick={openNewTaskEditor} disabled={!selectedScope}>
      <Icon name="add" className="size-4" /> {t('sessions.scheduledTasks.dialog.actions.newTask')}
    </Button>
  );

  return (
    <>
      {layout === 'mobile' ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-4 pb-[calc(1rem+var(--oc-safe-area-bottom,0px))]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">{projectSelector}</div>
              {newTaskButton}
            </div>
            {tasksList}
          </div>
        </div>
      ) : (
        // Full-page surface replacing the chat area (mounted inside <main>).
        // Master-detail: a scrollable scope list at the left, the selected
        // scope's tasks at the right. The app Header shows the surface title,
        // so the page itself only carries the close affordance.
        <div className="absolute inset-0 z-10 flex flex-col bg-background">
          <div className="@container flex min-h-0 flex-1">
            <nav aria-label={t('sessions.scheduledTasks.dialog.project.label')} className="hidden w-56 shrink-0 flex-col border-e border-border/50 @3xl:flex">
              <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
                <p className="px-2 py-2 typography-meta font-medium text-muted-foreground">{t('sessions.scheduledTasks.dialog.project.label')}</p>
                {!scopes.length ? (
                  <div className="px-2 py-2 typography-meta text-muted-foreground">
                    {t('sessions.scheduledTasks.dialog.project.empty')}
                  </div>
                ) : null}
                {scopes.filter((scope) => scope.kind === 'chats' || scope.kind === 'workspace').map((scope) => (
                  scope.kind === 'workspace' ? renderWorkspaceScope(scope) : renderScopeButton(scope, scopeLabel(scope))
                ))}
                {projects.length ? (
                  <details className="mt-2 border-t border-border/50 pt-2">
                    <summary className="cursor-pointer rounded-md px-2 py-1.5 typography-meta text-muted-foreground focus-visible:bg-interactive-hover focus-visible:outline-none">
                      {t('sessions.scheduledTasks.dialog.legacyProjects')}
                    </summary>
                    {scopes.filter((scope) => scope.kind === 'legacyProject').map((scope) => renderScopeButton(scope, scopeLabel(scope)))}
                  </details>
                ) : null}
              </div>
            </nav>
            <div className="min-w-0 flex-1 overflow-y-auto px-4 py-4 @3xl:px-6">
              <div className="mx-auto w-full max-w-4xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 @3xl:hidden">{projectSelector}</div>
                  <div className="hidden min-w-0 flex-1 items-center gap-2 typography-ui-header font-semibold @3xl:flex">
                    {selectedScope ? scopeLabel(selectedScope, true) : null}
                    {selectedScope?.kind === 'workspace' ? <span className="shrink-0 typography-meta font-normal text-muted-foreground">· {t('workspaces.allFolders')}</span> : null}
                  </div>
                  {newTaskButton}
                </div>
                {tasksList}
              </div>
            </div>
          </div>
        </div>
      )}

      <ScheduledTaskEditorDialog
        open={editorOpen}
        task={editorTask}
        // The editor works in the task's own scope: an existing task keeps
        // the project it was captured with even if the selection has moved.
        projectId={editorOwnerRef.current || selectedScope?.ownerId || ''}
        initialTarget={editorInitialTarget}
        onOpenChange={setEditorOpen}
        onSave={handleSaveTask}
      />
    </>
  );
}

/** The desktop page, open while the UI store says so. The mobile shell mounts
 *  ScheduledTasksView in its own fullscreen surface instead. */
export function ScheduledTasksDialog() {
  const open = useUIStore((state) => state.isScheduledTasksDialogOpen);
  const setOpen = useUIStore((state) => state.setScheduledTasksDialogOpen);
  const leave = React.useCallback(() => setOpen(false), [setOpen]);
  return open ? <ScheduledTasksView layout="page" onLeave={leave} /> : null;
}
