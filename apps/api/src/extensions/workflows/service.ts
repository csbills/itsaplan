import {
  agentRun,
  agentWorkflow,
  agentWorkflowRun,
  agentWorkflowStep,
  agentWorkflowStepRun,
  agentWorkflowTrigger,
  aiAgent,
  db,
  issue,
  issueType,
  label,
  project,
  projectColumn,
  user,
  type DbExecutor,
} from '@repo/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { getTeamLimits } from '#shared/limits';
import { agentWorksInProject, canTriggerAgent } from '#modules/agents/core/service';
import { emitRunsCanceled } from '#modules/agents/core/run-finished';
import { executionState } from '#modules/agents/core/run-queue';
import { minCronIntervalSeconds, nextCronRun } from '#modules/agents/schedules/cron';
import {
  validateWorkflowSteps,
  validateWorkflowTriggers,
  type StepDraft,
  type TriggerDraft,
  type WorkflowMaxRoundsBehavior,
  type WorkflowStepRole,
  type WorkflowTriggerType,
} from './review';

export type WorkflowStatus = 'active' | 'paused';
export type WorkflowRunStatus = 'running' | 'completed' | 'failed' | 'canceled';
export type WorkflowRunTriggerType = WorkflowTriggerType | 'action';
export type WorkflowStepRunStatus =
  'queued' | 'running' | 'completed' | 'sent_back' | 'failed' | 'canceled';

export interface WorkflowTriggerDTO {
  id: number;
  position: number;
  name: string;
  type: WorkflowTriggerType;
  enabled: boolean;
  columnId: number | null;
  labelId: number | null;
  issueTypeId: number | null;
  cron: string | null;
  nextRunAt: string | null;
  lastTriggeredAt: string | null;
  prompt: string;
  entryStepKey: string | null;
}

export interface WorkflowStepDTO {
  id: number;
  stepKey: string;
  position: number;
  name: string;
  agentId: number;
  agentName: string;
  agentKind: string;
  prompt: string;
  role: WorkflowStepRole;
  sendBackToStepKey: string | null;
  maxRounds: number;
  onMaxRounds: WorkflowMaxRoundsBehavior;
  continueConversation: boolean;
}

export interface WorkflowDTO {
  id: number;
  projectId: number;
  name: string;
  description: string;
  status: WorkflowStatus;
  runningCount: number;
  lastRunStatus: WorkflowRunStatus | null;
  lastRunAt: string | null;
  triggers: WorkflowTriggerDTO[];
  steps: WorkflowStepDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowOptionDTO {
  id: number;
  name: string;
  status: WorkflowStatus;
  stepCount: number;
}

export interface WorkflowStepRunDTO {
  id: number;
  stepKey: string;
  stepName: string;
  stepRole: WorkflowStepRole;
  agentId: number | null;
  agentName: string;
  agentRunId: number | null;
  sequence: number;
  round: number;
  status: WorkflowStepRunStatus;
  taskPrompt: string;
  feedbackNotes: string | null;
  output: string | null;
  decision: 'approve' | 'send_back' | null;
  decisionNotes: string | null;
  sentBackToStepKey: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface WorkflowRunSummaryDTO {
  id: number;
  workflowId: number;
  triggerId: number | null;
  triggerType: WorkflowRunTriggerType;
  triggerSummary: string;
  issueId: number | null;
  issueIdentifier: string | null;
  issueTitle: string | null;
  startedByName: string | null;
  status: WorkflowRunStatus;
  currentStepKey: string | null;
  currentRound: number;
  stepRunCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface WorkflowRunDetailDTO extends WorkflowRunSummaryDTO {
  inputPrompt: string;
  steps: WorkflowStepRunDTO[];
}

export interface WorkflowWriteInput {
  name: string;
  description?: string;
  status?: WorkflowStatus;
  triggers?: TriggerDraft[];
  steps: StepDraft[];
}

async function assertWorkflowRefs(
  projectId: number,
  teamId: number,
  actorUserId: string,
  steps: StepDraft[],
  triggers: TriggerDraft[],
): Promise<void> {
  const stepErr = validateWorkflowSteps(steps);
  if (stepErr) throw new HttpError(400, stepErr);

  const stepKeys = new Set(steps.map((s) => s.stepKey.trim()));
  const triggerErr = validateWorkflowTriggers(triggers, stepKeys);
  if (triggerErr) throw new HttpError(400, triggerErr);

  const uniqueAgentIds = [...new Set(steps.map((s) => s.agentId))];
  for (const agentId of uniqueAgentIds) {
    if (!(await agentWorksInProject(agentId, projectId))) {
      throw new HttpError(400, 'Select agents that work in this project');
    }
    if (!(await canTriggerAgent(agentId, actorUserId))) {
      throw new HttpError(403, 'One of the selected agents only takes tasks from its owner');
    }
  }

  const columnIds = [
    ...new Set(triggers.map((t) => t.columnId).filter((v): v is number => v != null)),
  ];
  if (columnIds.length > 0) {
    const found = await db
      .select({ id: projectColumn.id })
      .from(projectColumn)
      .where(and(eq(projectColumn.projectId, projectId), inArray(projectColumn.id, columnIds)));
    if (found.length !== columnIds.length) {
      throw new HttpError(400, 'Select a status column from this project');
    }
  }

  const labelIds = [
    ...new Set(triggers.map((t) => t.labelId).filter((v): v is number => v != null)),
  ];
  if (labelIds.length > 0) {
    const found = await db
      .select({ id: label.id })
      .from(label)
      .where(and(eq(label.projectId, projectId), inArray(label.id, labelIds)));
    if (found.length !== labelIds.length) {
      throw new HttpError(400, 'Select a label from this project');
    }
  }

  const typeIds = [
    ...new Set(triggers.map((t) => t.issueTypeId).filter((v): v is number => v != null)),
  ];
  if (typeIds.length > 0) {
    const found = await db
      .select({ id: issueType.id })
      .from(issueType)
      .where(and(eq(issueType.projectId, projectId), inArray(issueType.id, typeIds)));
    if (found.length !== typeIds.length) {
      throw new HttpError(400, 'Select an issue type from this project');
    }
  }

  const { minScheduleIntervalSeconds } = await getTeamLimits(teamId);
  for (const trigger of triggers) {
    if (trigger.type !== 'cron') continue;
    const expr = trigger.cron?.trim() ?? '';
    nextCronRun(expr);
    if (
      minScheduleIntervalSeconds > 0 &&
      minCronIntervalSeconds(expr) < minScheduleIntervalSeconds
    ) {
      const minutes = Math.ceil(minScheduleIntervalSeconds / 60);
      throw new HttpError(400, `A scheduled workflow runs at most once every ${minutes} minutes`);
    }
  }
}

async function hydrateWorkflows(
  rows: {
    id: number;
    projectId: number;
    name: string;
    description: string;
    status: string;
    runningCount: number;
    lastRunStatus: string | null;
    lastRunAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }[],
): Promise<WorkflowDTO[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [triggerRows, stepRows] = await Promise.all([
    db
      .select()
      .from(agentWorkflowTrigger)
      .where(inArray(agentWorkflowTrigger.workflowId, ids))
      .orderBy(asc(agentWorkflowTrigger.position), asc(agentWorkflowTrigger.id)),
    db
      .select({
        id: agentWorkflowStep.id,
        workflowId: agentWorkflowStep.workflowId,
        stepKey: agentWorkflowStep.stepKey,
        position: agentWorkflowStep.position,
        name: agentWorkflowStep.name,
        agentId: agentWorkflowStep.agentId,
        agentName: user.name,
        agentKind: aiAgent.kind,
        prompt: agentWorkflowStep.prompt,
        role: agentWorkflowStep.role,
        sendBackToStepKey: agentWorkflowStep.sendBackToStepKey,
        maxRounds: agentWorkflowStep.maxRounds,
        onMaxRounds: agentWorkflowStep.onMaxRounds,
        continueConversation: agentWorkflowStep.continueConversation,
      })
      .from(agentWorkflowStep)
      .innerJoin(aiAgent, eq(aiAgent.id, agentWorkflowStep.agentId))
      .innerJoin(user, eq(user.id, aiAgent.userId))
      .where(inArray(agentWorkflowStep.workflowId, ids))
      .orderBy(asc(agentWorkflowStep.position), asc(agentWorkflowStep.id)),
  ]);

  const triggersByWorkflow = new Map<number, WorkflowTriggerDTO[]>();
  for (const t of triggerRows) {
    const list = triggersByWorkflow.get(t.workflowId) ?? [];
    list.push({
      id: t.id,
      position: t.position,
      name: t.name,
      type: t.type as WorkflowTriggerType,
      enabled: t.enabled,
      columnId: t.columnId,
      labelId: t.labelId,
      issueTypeId: t.issueTypeId,
      cron: t.cron,
      nextRunAt: t.nextRunAt ? iso(t.nextRunAt) : null,
      lastTriggeredAt: t.lastTriggeredAt ? iso(t.lastTriggeredAt) : null,
      prompt: t.prompt,
      entryStepKey: t.entryStepKey,
    });
    triggersByWorkflow.set(t.workflowId, list);
  }

  const stepsByWorkflow = new Map<number, WorkflowStepDTO[]>();
  for (const s of stepRows) {
    const list = stepsByWorkflow.get(s.workflowId) ?? [];
    list.push({
      id: s.id,
      stepKey: s.stepKey,
      position: s.position,
      name: s.name,
      agentId: s.agentId,
      agentName: s.agentName,
      agentKind: s.agentKind,
      prompt: s.prompt,
      role: s.role as WorkflowStepRole,
      sendBackToStepKey: s.sendBackToStepKey,
      maxRounds: s.maxRounds,
      onMaxRounds: s.onMaxRounds as WorkflowMaxRoundsBehavior,
      continueConversation: s.continueConversation,
    });
    stepsByWorkflow.set(s.workflowId, list);
  }

  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    name: r.name,
    description: r.description,
    status: r.status as WorkflowStatus,
    runningCount: r.runningCount,
    lastRunStatus: r.lastRunStatus as WorkflowRunStatus | null,
    lastRunAt: r.lastRunAt ? iso(r.lastRunAt) : null,
    triggers: triggersByWorkflow.get(r.id) ?? [],
    steps: stepsByWorkflow.get(r.id) ?? [],
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  }));
}

const workflowSummaryColumns = {
  id: agentWorkflow.id,
  projectId: agentWorkflow.projectId,
  name: agentWorkflow.name,
  description: agentWorkflow.description,
  status: agentWorkflow.status,
  runningCount: sql<number>`(
    select count(*)::int from ${agentWorkflowRun} r
    where r.workflow_id = ${agentWorkflow.id} and r.status = 'running'
  )`,
  lastRunStatus: sql<string | null>`(
    select r.status from ${agentWorkflowRun} r
    where r.workflow_id = ${agentWorkflow.id}
    order by r.id desc limit 1
  )`,
  lastRunAt: sql<Date | null>`(
    select r.started_at from ${agentWorkflowRun} r
    where r.workflow_id = ${agentWorkflow.id}
    order by r.id desc limit 1
  )`.mapWith(agentWorkflowRun.startedAt),
  createdAt: agentWorkflow.createdAt,
  updatedAt: agentWorkflow.updatedAt,
};

export async function listWorkflows(projectId: number): Promise<WorkflowDTO[]> {
  const rows = await db
    .select(workflowSummaryColumns)
    .from(agentWorkflow)
    .where(eq(agentWorkflow.projectId, projectId))
    .orderBy(desc(agentWorkflow.id));
  return hydrateWorkflows(rows);
}

export async function listWorkflowOptions(projectId: number): Promise<WorkflowOptionDTO[]> {
  const rows = await db
    .select({
      id: agentWorkflow.id,
      name: agentWorkflow.name,
      status: agentWorkflow.status,
      stepCount: sql<number>`(
        select count(*)::int from ${agentWorkflowStep} s
        where s.workflow_id = ${agentWorkflow.id}
      )`,
    })
    .from(agentWorkflow)
    .where(eq(agentWorkflow.projectId, projectId))
    .orderBy(asc(agentWorkflow.name), asc(agentWorkflow.id));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status as WorkflowStatus,
    stepCount: row.stepCount,
  }));
}

export async function getWorkflow(
  projectId: number,
  workflowId: number,
): Promise<WorkflowDTO | null> {
  const rows = await db
    .select(workflowSummaryColumns)
    .from(agentWorkflow)
    .where(and(eq(agentWorkflow.projectId, projectId), eq(agentWorkflow.id, workflowId)));
  if (rows.length === 0) return null;
  return (await hydrateWorkflows(rows))[0] ?? null;
}

async function replaceTriggersAndSteps(
  tx: DbExecutor,
  workflowId: number,
  workflowActive: boolean,
  triggers: TriggerDraft[] | undefined,
  steps: StepDraft[] | undefined,
): Promise<void> {
  if (steps !== undefined) {
    await tx.delete(agentWorkflowStep).where(eq(agentWorkflowStep.workflowId, workflowId));
    if (steps.length > 0) {
      await tx.insert(agentWorkflowStep).values(
        steps.map((step, index) => ({
          workflowId,
          stepKey: step.stepKey.trim(),
          position: index,
          name: step.name.trim(),
          agentId: step.agentId,
          prompt: step.prompt?.trim() ?? '',
          role: step.role ?? 'worker',
          sendBackToStepKey:
            (step.role ?? 'worker') === 'reviewer' ? step.sendBackToStepKey?.trim() || null : null,
          maxRounds: (step.role ?? 'worker') === 'reviewer' ? (step.maxRounds ?? 3) : 1,
          onMaxRounds: step.onMaxRounds ?? 'fail',
          continueConversation: step.continueConversation ?? true,
        })),
      );
    }
  }

  if (triggers !== undefined) {
    await tx.delete(agentWorkflowTrigger).where(eq(agentWorkflowTrigger.workflowId, workflowId));
    if (triggers.length > 0) {
      await tx.insert(agentWorkflowTrigger).values(
        triggers.map((trigger, index) => {
          const cronExpr = trigger.type === 'cron' ? (trigger.cron?.trim() ?? null) : null;
          const enabled = trigger.enabled ?? true;
          return {
            workflowId,
            position: index,
            name: trigger.name?.trim() ?? '',
            type: trigger.type,
            enabled,
            columnId:
              trigger.type === 'status_entered' || trigger.type === 'issue_created'
                ? (trigger.columnId ?? null)
                : null,
            labelId:
              trigger.type === 'label_added' ||
              trigger.type === 'status_entered' ||
              trigger.type === 'issue_created'
                ? (trigger.labelId ?? null)
                : null,
            issueTypeId:
              trigger.type === 'status_entered' ||
              trigger.type === 'issue_created' ||
              trigger.type === 'label_added'
                ? (trigger.issueTypeId ?? null)
                : null,
            cron: cronExpr,
            nextRunAt: cronExpr && enabled && workflowActive ? nextCronRun(cronExpr) : null,
            prompt: trigger.prompt?.trim() ?? '',
            entryStepKey: trigger.entryStepKey?.trim() || null,
          };
        }),
      );
    }
  }
}

export async function createWorkflow(
  projectId: number,
  teamId: number,
  actorUserId: string,
  input: WorkflowWriteInput,
): Promise<WorkflowDTO> {
  const name = input.name.trim();
  if (!name) throw new HttpError(400, 'Workflow name is required');
  const triggers: TriggerDraft[] =
    input.triggers && input.triggers.length > 0
      ? input.triggers
      : [{ type: 'manual', enabled: true }];
  await assertWorkflowRefs(projectId, teamId, actorUserId, input.steps, triggers);

  const status: WorkflowStatus = input.status ?? 'active';
  const id = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(agentWorkflow)
      .values({
        projectId,
        name,
        description: input.description?.trim() ?? '',
        status,
        createdByUserId: actorUserId,
      })
      .returning({ id: agentWorkflow.id });
    await replaceTriggersAndSteps(tx, created!.id, status === 'active', triggers, input.steps);
    return created!.id;
  });

  return (await getWorkflow(projectId, id))!;
}

export async function updateWorkflow(
  projectId: number,
  teamId: number,
  workflowId: number,
  actorUserId: string,
  patch: Partial<WorkflowWriteInput>,
): Promise<WorkflowDTO | null> {
  const current = await getWorkflow(projectId, workflowId);
  if (!current) return null;

  const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!nextName) throw new HttpError(400, 'Workflow name is required');

  const nextStatus: WorkflowStatus = patch.status ?? current.status;
  const nextSteps: StepDraft[] =
    patch.steps ??
    current.steps.map((s) => ({
      stepKey: s.stepKey,
      name: s.name,
      agentId: s.agentId,
      prompt: s.prompt,
      role: s.role,
      sendBackToStepKey: s.sendBackToStepKey,
      maxRounds: s.maxRounds,
      onMaxRounds: s.onMaxRounds,
      continueConversation: s.continueConversation,
    }));
  const nextTriggers: TriggerDraft[] =
    patch.triggers ??
    current.triggers.map((t) => ({
      name: t.name,
      type: t.type,
      enabled: t.enabled,
      columnId: t.columnId,
      labelId: t.labelId,
      issueTypeId: t.issueTypeId,
      cron: t.cron,
      prompt: t.prompt,
      entryStepKey: t.entryStepKey,
    }));

  if (patch.steps !== undefined || patch.triggers !== undefined) {
    await assertWorkflowRefs(projectId, teamId, actorUserId, nextSteps, nextTriggers);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(agentWorkflow)
      .set({
        name: nextName,
        ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(agentWorkflow.id, workflowId), eq(agentWorkflow.projectId, projectId)));

    if (patch.steps !== undefined || patch.triggers !== undefined) {
      await replaceTriggersAndSteps(
        tx,
        workflowId,
        nextStatus === 'active',
        patch.triggers,
        patch.steps,
      );
    }
    if (
      patch.triggers === undefined &&
      patch.status !== undefined &&
      patch.status !== current.status
    ) {
      // Resuming a workflow recomputes nextRunAt from now so missed ticks do not burst.
      const cronTriggers = current.triggers.filter((t) => t.type === 'cron' && t.cron);
      for (const trigger of cronTriggers) {
        await tx
          .update(agentWorkflowTrigger)
          .set({
            nextRunAt:
              nextStatus === 'active' && trigger.enabled ? nextCronRun(trigger.cron!) : null,
          })
          .where(eq(agentWorkflowTrigger.id, trigger.id));
      }
    }
  });

  return getWorkflow(projectId, workflowId);
}

export async function deleteWorkflow(
  projectId: number,
  workflowId: number,
  actorUserId: string | null = null,
): Promise<boolean> {
  const runningRuns = await db
    .select({ id: agentWorkflowRun.id })
    .from(agentWorkflowRun)
    .where(
      and(eq(agentWorkflowRun.workflowId, workflowId), eq(agentWorkflowRun.status, 'running')),
    );

  if (runningRuns.length > 0) {
    await cancelWorkflowRunsInternal(
      runningRuns.map((r) => r.id),
      actorUserId,
    );
  }

  const deleted = await db
    .delete(agentWorkflow)
    .where(and(eq(agentWorkflow.id, workflowId), eq(agentWorkflow.projectId, projectId)))
    .returning({ id: agentWorkflow.id });
  return deleted.length > 0;
}

const runSummaryColumns = {
  id: agentWorkflowRun.id,
  workflowId: agentWorkflowRun.workflowId,
  triggerId: agentWorkflowRun.triggerId,
  triggerType: agentWorkflowRun.triggerType,
  triggerSummary: agentWorkflowRun.triggerSummary,
  issueId: agentWorkflowRun.issueId,
  issueIdentifier: sql<
    string | null
  >`CASE WHEN ${issue.id} IS NOT NULL THEN ${project.key} || '-' || ${issue.sequenceNumber} ELSE NULL END`,
  issueTitle: issue.title,
  startedByName: user.name,
  status: agentWorkflowRun.status,
  inputPrompt: agentWorkflowRun.inputPrompt,
  currentStepKey: agentWorkflowRun.currentStepKey,
  currentRound: agentWorkflowRun.currentRound,
  stepRunCount: sql<number>`(
    select count(*)::int from ${agentWorkflowStepRun} sr
    where sr.workflow_run_id = ${agentWorkflowRun.id}
  )`,
  totalInputTokens: sql<number>`coalesce((
    select sum(coalesce(sr.input_tokens, 0))::int from ${agentWorkflowStepRun} sr
    where sr.workflow_run_id = ${agentWorkflowRun.id}
  ), 0)`,
  totalOutputTokens: sql<number>`coalesce((
    select sum(coalesce(sr.output_tokens, 0))::int from ${agentWorkflowStepRun} sr
    where sr.workflow_run_id = ${agentWorkflowRun.id}
  ), 0)`,
  error: agentWorkflowRun.error,
  startedAt: agentWorkflowRun.startedAt,
  finishedAt: agentWorkflowRun.finishedAt,
};

function mapRunSummary(row: {
  id: number;
  workflowId: number;
  triggerId: number | null;
  triggerType: string;
  triggerSummary: string;
  issueId: number | null;
  issueIdentifier: string | null;
  issueTitle: string | null;
  startedByName: string | null;
  status: string;
  currentStepKey: string | null;
  currentRound: number;
  stepRunCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}): WorkflowRunSummaryDTO {
  return {
    id: row.id,
    workflowId: row.workflowId,
    triggerId: row.triggerId,
    triggerType: row.triggerType as WorkflowRunTriggerType,
    triggerSummary: row.triggerSummary,
    issueId: row.issueId,
    issueIdentifier: row.issueIdentifier,
    issueTitle: row.issueTitle ?? null,
    startedByName: row.startedByName ?? null,
    status: row.status as WorkflowRunStatus,
    currentStepKey: row.currentStepKey,
    currentRound: row.currentRound,
    stepRunCount: row.stepRunCount,
    totalInputTokens: row.totalInputTokens,
    totalOutputTokens: row.totalOutputTokens,
    error: row.error,
    startedAt: iso(row.startedAt),
    finishedAt: row.finishedAt ? iso(row.finishedAt) : null,
  };
}

export async function listWorkflowRuns(
  projectId: number,
  workflowId: number,
  window: { limit: number; offset: number },
): Promise<{ items: WorkflowRunSummaryDTO[]; total: number }> {
  const [rows, counted] = await Promise.all([
    db
      .select(runSummaryColumns)
      .from(agentWorkflowRun)
      .leftJoin(issue, eq(issue.id, agentWorkflowRun.issueId))
      .leftJoin(project, eq(project.id, issue.projectId))
      .leftJoin(user, eq(user.id, agentWorkflowRun.startedByUserId))
      .where(
        and(eq(agentWorkflowRun.projectId, projectId), eq(agentWorkflowRun.workflowId, workflowId)),
      )
      .orderBy(desc(agentWorkflowRun.id))
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentWorkflowRun)
      .where(
        and(eq(agentWorkflowRun.projectId, projectId), eq(agentWorkflowRun.workflowId, workflowId)),
      ),
  ]);
  return {
    items: rows.map(mapRunSummary),
    total: counted[0]?.count ?? 0,
  };
}

function resolveStepRunStatus(
  stored: string,
  agentExecState: string | null,
): WorkflowStepRunStatus {
  if (stored === 'pending') {
    return agentExecState === 'running' ? 'running' : 'queued';
  }
  return stored as WorkflowStepRunStatus;
}

export async function getWorkflowRun(
  projectId: number,
  workflowId: number,
  runId: number,
): Promise<WorkflowRunDetailDTO | null> {
  const [row] = await db
    .select(runSummaryColumns)
    .from(agentWorkflowRun)
    .leftJoin(issue, eq(issue.id, agentWorkflowRun.issueId))
    .leftJoin(project, eq(project.id, issue.projectId))
    .leftJoin(user, eq(user.id, agentWorkflowRun.startedByUserId))
    .where(
      and(
        eq(agentWorkflowRun.projectId, projectId),
        eq(agentWorkflowRun.workflowId, workflowId),
        eq(agentWorkflowRun.id, runId),
      ),
    );
  if (!row) return null;

  const stepRows = await db
    .select({
      id: agentWorkflowStepRun.id,
      stepKey: agentWorkflowStepRun.stepKey,
      stepName: agentWorkflowStepRun.stepName,
      stepRole: agentWorkflowStepRun.stepRole,
      agentId: agentWorkflowStepRun.agentId,
      agentName: agentWorkflowStepRun.agentName,
      agentRunId: agentWorkflowStepRun.agentRunId,
      sequence: agentWorkflowStepRun.sequence,
      round: agentWorkflowStepRun.round,
      status: agentWorkflowStepRun.status,
      agentExecState: sql<
        string | null
      >`CASE WHEN ${agentRun.id} IS NOT NULL THEN ${executionState} ELSE NULL END`,
      taskPrompt: agentWorkflowStepRun.taskPrompt,
      feedbackNotes: agentWorkflowStepRun.feedbackNotes,
      output: agentWorkflowStepRun.output,
      decision: agentWorkflowStepRun.decision,
      decisionNotes: agentWorkflowStepRun.decisionNotes,
      sentBackToStepKey: agentWorkflowStepRun.sentBackToStepKey,
      inputTokens: agentWorkflowStepRun.inputTokens,
      outputTokens: agentWorkflowStepRun.outputTokens,
      error: agentWorkflowStepRun.error,
      startedAt: agentWorkflowStepRun.startedAt,
      finishedAt: agentWorkflowStepRun.finishedAt,
    })
    .from(agentWorkflowStepRun)
    .leftJoin(agentRun, eq(agentRun.id, agentWorkflowStepRun.agentRunId))
    .where(eq(agentWorkflowStepRun.workflowRunId, runId))
    .orderBy(asc(agentWorkflowStepRun.sequence), asc(agentWorkflowStepRun.id));

  return {
    ...mapRunSummary(row),
    inputPrompt: row.inputPrompt,
    steps: stepRows.map((s) => ({
      id: s.id,
      stepKey: s.stepKey,
      stepName: s.stepName,
      stepRole: s.stepRole as WorkflowStepRole,
      agentId: s.agentId,
      agentName: s.agentName,
      agentRunId: s.agentRunId,
      sequence: s.sequence,
      round: s.round,
      status: resolveStepRunStatus(s.status, s.agentExecState),
      taskPrompt: s.taskPrompt,
      feedbackNotes: s.feedbackNotes,
      output: s.output,
      decision: (s.decision as 'approve' | 'send_back' | null) ?? null,
      decisionNotes: s.decisionNotes,
      sentBackToStepKey: s.sentBackToStepKey,
      inputTokens: s.inputTokens,
      outputTokens: s.outputTokens,
      error: s.error,
      startedAt: iso(s.startedAt),
      finishedAt: s.finishedAt ? iso(s.finishedAt) : null,
    })),
  };
}

async function cancelWorkflowRunsInternal(
  workflowRunIds: number[],
  actorUserId: string | null,
): Promise<number> {
  if (workflowRunIds.length === 0) return 0;
  const now = new Date();
  const updated = await db
    .update(agentWorkflowRun)
    .set({ status: 'canceled', finishedAt: now })
    .where(
      and(inArray(agentWorkflowRun.id, workflowRunIds), eq(agentWorkflowRun.status, 'running')),
    )
    .returning({ id: agentWorkflowRun.id });
  if (updated.length === 0) return 0;

  const canceledIds = updated.map((r) => r.id);
  const stepRuns = await db
    .update(agentWorkflowStepRun)
    .set({ status: 'canceled', finishedAt: now })
    .where(
      and(
        inArray(agentWorkflowStepRun.workflowRunId, canceledIds),
        inArray(agentWorkflowStepRun.status, ['pending', 'running']),
      ),
    )
    .returning({ agentRunId: agentWorkflowStepRun.agentRunId });

  const agentRunIds = stepRuns.map((s) => s.agentRunId).filter((id): id is number => id != null);
  if (agentRunIds.length > 0) {
    const canceledAgentRuns = await db
      .update(agentRun)
      .set({ status: 'canceled', executionStartedAt: null, finishedAt: now })
      .where(and(inArray(agentRun.id, agentRunIds), eq(agentRun.status, 'pending')))
      .returning({ id: agentRun.id });
    await emitRunsCanceled(
      canceledAgentRuns.map((r) => r.id),
      actorUserId,
    );
  }
  return updated.length;
}

export async function cancelWorkflowRun(
  projectId: number,
  workflowId: number,
  runId: number,
  actorUserId: string,
): Promise<WorkflowRunDetailDTO | null> {
  const existing = await getWorkflowRun(projectId, workflowId, runId);
  if (!existing) return null;
  if (existing.status === 'running') {
    await cancelWorkflowRunsInternal([runId], actorUserId);
  }
  return getWorkflowRun(projectId, workflowId, runId);
}
