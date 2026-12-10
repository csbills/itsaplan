import type { AgentConfig } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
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
  project,
  user,
} from '@repo/db';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { HttpError } from '#shared/lib';
import { isTeamLocked } from '#shared/workspace-locks';
import type { AgentWork } from '#modules/agents/core/agent-build';
import { runOrigin } from '#modules/agents/core/run-initiator';
import { enqueueAgentRun } from '#modules/agents/core/run-queue';
import { agentWorksInProject, canTriggerAgent } from '#modules/agents/core/service';
import { nextCronRun } from '#modules/agents/schedules/cron';
import type { ActivityActor } from '#modules/issues/activity';
import type { ProjectEvent } from '#modules/webhooks/emit';
import {
  buildStepPrompt,
  parseReviewDecision,
  resolveSendBackTarget,
  type WorkflowMaxRoundsBehavior,
  type WorkflowStepRole,
} from './review';
import type { WorkflowRunTriggerType } from './service';

interface WorkflowStepRecord {
  id: number;
  workflowId: number;
  stepKey: string;
  position: number;
  name: string;
  agentId: number;
  agentName: string;
  agentKind: string;
  agentUserId: string;
  prompt: string;
  role: WorkflowStepRole;
  sendBackToStepKey: string | null;
  maxRounds: number;
  onMaxRounds: WorkflowMaxRoundsBehavior;
  continueConversation: boolean;
}

function actorUserIdOf(actor: ActivityActor): string | null {
  return typeof actor === 'string' ? actor : null;
}

async function loadWorkflowSteps(workflowId: number): Promise<WorkflowStepRecord[]> {
  const rows = await db
    .select({
      id: agentWorkflowStep.id,
      workflowId: agentWorkflowStep.workflowId,
      stepKey: agentWorkflowStep.stepKey,
      position: agentWorkflowStep.position,
      name: agentWorkflowStep.name,
      agentId: agentWorkflowStep.agentId,
      agentName: user.name,
      agentKind: aiAgent.kind,
      agentUserId: aiAgent.userId,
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
    .where(eq(agentWorkflowStep.workflowId, workflowId))
    .orderBy(asc(agentWorkflowStep.position), asc(agentWorkflowStep.id));

  return rows.map((row) => ({
    ...row,
    role: row.role as WorkflowStepRole,
    onMaxRounds: row.onMaxRounds as WorkflowMaxRoundsBehavior,
  }));
}

async function loadIssueSummary(
  projectId: number,
  issueId: number | null,
): Promise<{ id: number; identifier: string; title: string } | null> {
  if (issueId == null) return null;
  const [row] = await db
    .select({
      id: issue.id,
      title: issue.title,
      identifier: sql<string>`${project.key} || '-' || ${issue.sequenceNumber}`,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(and(eq(issue.id, issueId), eq(issue.projectId, projectId)));
  return row ?? null;
}

async function enqueueStepRun(params: {
  workflowRunId: number;
  workflowName: string;
  projectId: number;
  issueId: number | null;
  issueIdentifier: string | null;
  issueTitle: string | null;
  triggerSummary: string;
  workflowInputPrompt: string;
  steps: WorkflowStepRecord[];
  step: WorkflowStepRecord;
  sequence: number;
  round: number;
  requestedByUserId: string | null;
  startedByUserId: string | null;
  parentRunId: number | null;
  previousStepName?: string | null;
  previousOutput?: string | null;
  feedbackNotes?: string | null;
}): Promise<number> {
  const { step, steps } = params;
  const stepIndex = steps.findIndex((s) => s.stepKey === step.stepKey);
  const sendBackTarget = step.role === 'reviewer' ? resolveSendBackTarget(steps, step) : null;

  const worksInProject = await agentWorksInProject(step.agentId, params.projectId);
  if (!worksInProject) {
    const now = new Date();
    const message = `Agent "${step.agentName}" no longer works in this project`;
    await db.insert(agentWorkflowStepRun).values({
      workflowRunId: params.workflowRunId,
      stepId: step.id,
      stepKey: step.stepKey,
      stepName: step.name,
      stepRole: step.role,
      agentId: step.agentId,
      agentName: step.agentName,
      sequence: params.sequence,
      round: params.round,
      status: 'failed',
      taskPrompt: step.prompt,
      feedbackNotes: params.feedbackNotes ?? null,
      error: message,
      startedAt: now,
      finishedAt: now,
    });
    await db
      .update(agentWorkflowRun)
      .set({ status: 'failed', error: message, finishedAt: now })
      .where(
        and(eq(agentWorkflowRun.id, params.workflowRunId), eq(agentWorkflowRun.status, 'running')),
      );
    return -1;
  }

  const prompt = buildStepPrompt({
    workflowName: params.workflowName,
    stepName: step.name,
    stepIndex: stepIndex >= 0 ? stepIndex : 0,
    totalSteps: steps.length,
    role: step.role,
    round: params.round,
    maxRounds: step.maxRounds,
    triggerSummary: params.triggerSummary,
    issueIdentifier: params.issueIdentifier,
    issueTitle: params.issueTitle,
    workflowInputPrompt: params.workflowInputPrompt,
    stepTask: step.prompt,
    previousStepName: params.previousStepName,
    previousOutput: params.previousOutput,
    feedbackNotes: params.feedbackNotes,
    sendBackTargetName: sendBackTarget?.name ?? null,
    hasReviewTool: step.agentKind === 'internal',
  });

  const conversationId = `wf-${params.workflowRunId}-step-${step.stepKey}`;
  const agentRunId = await enqueueAgentRun({
    agentId: step.agentId,
    projectId: params.projectId,
    issueId: params.issueId,
    sourceActivityId: null,
    requestedByUserId: params.requestedByUserId,
    startedByUserId: params.startedByUserId,
    parentRunId: params.parentRunId,
    prompt,
    trigger: 'event',
    conversation: {
      id: conversationId,
      continues: params.round > 1 && step.continueConversation,
    },
  });

  await db.insert(agentWorkflowStepRun).values({
    workflowRunId: params.workflowRunId,
    stepId: step.id,
    stepKey: step.stepKey,
    stepName: step.name,
    stepRole: step.role,
    agentId: step.agentId,
    agentName: step.agentName,
    agentRunId,
    sequence: params.sequence,
    round: params.round,
    status: 'pending',
    taskPrompt: step.prompt || params.workflowInputPrompt,
    feedbackNotes: params.feedbackNotes ?? null,
  });

  await db
    .update(agentWorkflowRun)
    .set({ currentStepKey: step.stepKey, currentRound: params.round })
    .where(eq(agentWorkflowRun.id, params.workflowRunId));

  return agentRunId;
}

export async function startWorkflowRun(input: {
  projectId: number;
  workflowId: number;
  triggerId?: number | null;
  triggerType: WorkflowRunTriggerType;
  triggerSummary: string;
  issueId?: number | null;
  inputPrompt?: string;
  entryStepKey?: string | null;
  actorUserId?: string | null;
  // Manual runs enforce that the caller can trigger every agent in the workflow and
  // allow running a paused workflow for testing.
  manual?: boolean;
}): Promise<{ id: number }> {
  const [workflow] = await db
    .select({
      id: agentWorkflow.id,
      projectId: agentWorkflow.projectId,
      name: agentWorkflow.name,
      status: agentWorkflow.status,
    })
    .from(agentWorkflow)
    .where(
      and(eq(agentWorkflow.id, input.workflowId), eq(agentWorkflow.projectId, input.projectId)),
    );

  if (!workflow) throw new HttpError(404, 'Workflow not found');
  if (!input.manual && workflow.status !== 'active') {
    throw new HttpError(409, 'Workflow is paused');
  }

  const steps = await loadWorkflowSteps(workflow.id);
  if (steps.length === 0) throw new HttpError(400, 'Workflow has no steps');

  if (input.manual && input.actorUserId) {
    if ((await originWorkflowId(input.actorUserId)) === workflow.id) {
      throw new HttpError(409, 'A workflow cannot trigger itself');
    }
    for (const step of steps) {
      if (!(await canTriggerAgent(step.agentId, input.actorUserId))) {
        throw new HttpError(403, `Agent "${step.agentName}" only takes tasks from its owner`);
      }
    }
  }

  let issueInfo: { id: number; identifier: string; title: string } | null = null;
  if (input.issueId != null) {
    issueInfo = await loadIssueSummary(input.projectId, input.issueId);
    if (!issueInfo) throw new HttpError(404, 'Issue not found');
  }

  let entryStepKey = input.entryStepKey ?? null;
  let triggerPrompt = '';
  let resolvedTriggerId: number | null = null;
  if (input.triggerId != null) {
    const [trigger] = await db
      .select({
        id: agentWorkflowTrigger.id,
        entryStepKey: agentWorkflowTrigger.entryStepKey,
        prompt: agentWorkflowTrigger.prompt,
      })
      .from(agentWorkflowTrigger)
      .where(
        and(
          eq(agentWorkflowTrigger.id, input.triggerId),
          eq(agentWorkflowTrigger.workflowId, workflow.id),
        ),
      );
    if (!trigger) throw new HttpError(400, 'Trigger does not belong to this workflow');
    resolvedTriggerId = trigger.id;
    entryStepKey = entryStepKey ?? trigger.entryStepKey;
    triggerPrompt = trigger.prompt;
  }

  const startStep =
    (entryStepKey ? steps.find((s) => s.stepKey === entryStepKey) : null) ?? steps[0]!;
  const origin = await runOrigin(input.actorUserId ?? null);
  const combinedInputPrompt = [triggerPrompt.trim(), input.inputPrompt?.trim() ?? '']
    .filter(Boolean)
    .join('\n\n');

  const [createdRun] = await db
    .insert(agentWorkflowRun)
    .values({
      workflowId: workflow.id,
      projectId: input.projectId,
      triggerId: resolvedTriggerId,
      triggerType: input.triggerType,
      triggerSummary: input.triggerSummary,
      issueId: issueInfo?.id ?? null,
      startedByUserId: origin.startedByUserId,
      requestedByUserId: input.manual ? origin.requestedByUserId : null,
      status: 'running',
      inputPrompt: combinedInputPrompt,
      currentStepKey: startStep.stepKey,
      currentRound: 1,
    })
    .returning({ id: agentWorkflowRun.id });

  if (resolvedTriggerId != null) {
    await db
      .update(agentWorkflowTrigger)
      .set({ lastTriggeredAt: new Date() })
      .where(eq(agentWorkflowTrigger.id, resolvedTriggerId));
  }

  await enqueueStepRun({
    workflowRunId: createdRun!.id,
    workflowName: workflow.name,
    projectId: input.projectId,
    issueId: issueInfo?.id ?? null,
    issueIdentifier: issueInfo?.identifier ?? null,
    issueTitle: issueInfo?.title ?? null,
    triggerSummary: input.triggerSummary,
    workflowInputPrompt: combinedInputPrompt,
    steps,
    step: startStep,
    sequence: 1,
    round: 1,
    requestedByUserId: input.manual ? origin.requestedByUserId : null,
    startedByUserId: origin.startedByUserId,
    parentRunId: origin.parentRunId,
  });

  return { id: createdRun!.id };
}

// Injects `submit_workflow_review` into internal agents executing a reviewer step so
// they record structured approval / send-back decisions directly.
export async function attachWorkflowReviewTool(
  config: AgentConfig,
  work: AgentWork,
): Promise<AgentConfig> {
  if (work.runId == null) return config;

  const [stepRun] = await db
    .select({
      id: agentWorkflowStepRun.id,
      stepRole: agentWorkflowStepRun.stepRole,
    })
    .from(agentWorkflowStepRun)
    .where(
      and(
        eq(agentWorkflowStepRun.agentRunId, work.runId),
        eq(agentWorkflowStepRun.stepRole, 'reviewer'),
      ),
    )
    .limit(1);

  if (!stepRun) return config;

  const reviewTool = createTool({
    id: 'submit_workflow_review',
    description:
      'Record your review verdict for this workflow step. Call with decision "approve" to advance ' +
      'to the next step, or "send_back" with clear notes to send the work back for a correction round.',
    inputSchema: z.object({
      decision: z.enum(['approve', 'send_back']),
      notes: z
        .string()
        .max(10_000)
        .optional()
        .describe('Actionable feedback when sending work back, or optional approval note.'),
    }),
    execute: async ({ decision, notes }) => {
      await db
        .update(agentWorkflowStepRun)
        .set({
          decision,
          decisionNotes: notes?.trim() || null,
        })
        .where(
          and(
            eq(agentWorkflowStepRun.id, stepRun.id),
            inArray(agentWorkflowStepRun.status, ['pending', 'running']),
          ),
        );
      return { recorded: true, decision };
    },
  });

  return {
    ...config,
    tools: {
      ...(config.tools ?? {}),
      submit_workflow_review: reviewTool,
    },
  };
}

async function handleFinishedRuns(payloads: unknown[]): Promise<void> {
  const runIds = payloads
    .map((p) => (p && typeof p === 'object' ? Number((p as { id?: unknown }).id) : NaN))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (runIds.length === 0) return;

  const stepRuns = await db
    .select()
    .from(agentWorkflowStepRun)
    .where(
      and(
        inArray(agentWorkflowStepRun.agentRunId, runIds),
        inArray(agentWorkflowStepRun.status, ['pending', 'running']),
      ),
    );
  if (stepRuns.length === 0) return;

  for (const stepRun of stepRuns) {
    await advanceWorkflowStep(stepRun.id);
  }
}

async function advanceWorkflowStep(stepRunId: number): Promise<void> {
  const [stepRun] = await db
    .select()
    .from(agentWorkflowStepRun)
    .where(eq(agentWorkflowStepRun.id, stepRunId));
  if (!stepRun || stepRun.agentRunId == null) return;
  if (stepRun.status !== 'pending' && stepRun.status !== 'running') return;

  const [runRow] = await db
    .select({
      status: agentRun.status,
      output: agentRun.output,
      lastError: agentRun.lastError,
      inputTokens: agentRun.inputTokens,
      outputTokens: agentRun.outputTokens,
      finishedAt: agentRun.finishedAt,
    })
    .from(agentRun)
    .where(eq(agentRun.id, stepRun.agentRunId));
  if (!runRow || runRow.status === 'pending') return;

  const [wfRun] = await db
    .select()
    .from(agentWorkflowRun)
    .where(eq(agentWorkflowRun.id, stepRun.workflowRunId));
  if (!wfRun) return;

  const finishedAt = runRow.finishedAt ?? new Date();

  // If the parent workflow run was already canceled/ended, close out the step run cleanly.
  if (wfRun.status !== 'running') {
    await db
      .update(agentWorkflowStepRun)
      .set({
        status: runRow.status === 'failed' ? 'failed' : 'canceled',
        output: runRow.output,
        inputTokens: runRow.inputTokens,
        outputTokens: runRow.outputTokens,
        error: runRow.lastError,
        finishedAt,
      })
      .where(
        and(
          eq(agentWorkflowStepRun.id, stepRun.id),
          inArray(agentWorkflowStepRun.status, ['pending', 'running']),
        ),
      );
    return;
  }

  if (runRow.status === 'canceled') {
    const claimed = await db
      .update(agentWorkflowStepRun)
      .set({ status: 'canceled', finishedAt })
      .where(
        and(
          eq(agentWorkflowStepRun.id, stepRun.id),
          inArray(agentWorkflowStepRun.status, ['pending', 'running']),
        ),
      )
      .returning({ id: agentWorkflowStepRun.id });
    if (claimed.length === 0) return;
    await db
      .update(agentWorkflowRun)
      .set({ status: 'canceled', finishedAt })
      .where(and(eq(agentWorkflowRun.id, wfRun.id), eq(agentWorkflowRun.status, 'running')));
    return;
  }

  if (runRow.status === 'failed') {
    const errMsg = runRow.lastError || `Step "${stepRun.stepName}" failed`;
    const claimed = await db
      .update(agentWorkflowStepRun)
      .set({
        status: 'failed',
        output: runRow.output,
        inputTokens: runRow.inputTokens,
        outputTokens: runRow.outputTokens,
        error: errMsg,
        finishedAt,
      })
      .where(
        and(
          eq(agentWorkflowStepRun.id, stepRun.id),
          inArray(agentWorkflowStepRun.status, ['pending', 'running']),
        ),
      )
      .returning({ id: agentWorkflowStepRun.id });
    if (claimed.length === 0) return;
    await db
      .update(agentWorkflowRun)
      .set({ status: 'failed', error: errMsg, finishedAt })
      .where(and(eq(agentWorkflowRun.id, wfRun.id), eq(agentWorkflowRun.status, 'running')));
    return;
  }

  // Success path: evaluate reviewer verdict (if reviewer) and decide next step.
  const [workflow] = await db
    .select({ id: agentWorkflow.id, name: agentWorkflow.name })
    .from(agentWorkflow)
    .where(eq(agentWorkflow.id, wfRun.workflowId));
  const steps = await loadWorkflowSteps(wfRun.workflowId);
  const currentStep = steps.find((s) => s.stepKey === stepRun.stepKey) ?? null;

  let stepOutcome: 'completed' | 'sent_back' = 'completed';
  let decision: 'approve' | 'send_back' | null =
    (stepRun.decision as 'approve' | 'send_back' | null) ?? null;
  let decisionNotes: string | null = stepRun.decisionNotes ?? null;
  let nextStep: WorkflowStepRecord | null = null;
  let feedbackNotes: string | null = null;
  let sentBackToStepKey: string | null = null;
  let failMessage: string | null = null;

  if (stepRun.stepRole === 'reviewer') {
    if (!decision) {
      const parsed = parseReviewDecision(runRow.output ?? '');
      decision = parsed.decision;
      decisionNotes = decisionNotes ?? parsed.notes;
    }

    if (decision === 'send_back') {
      const maxRounds = currentStep?.maxRounds ?? 3;
      const onMaxRounds = currentStep?.onMaxRounds ?? 'fail';
      const target = currentStep ? resolveSendBackTarget(steps, currentStep) : null;

      if (target && stepRun.round < maxRounds) {
        stepOutcome = 'sent_back';
        nextStep = target;
        sentBackToStepKey = target.stepKey;
        feedbackNotes = decisionNotes || runRow.output || 'Changes requested by reviewer.';
      } else if (onMaxRounds === 'continue') {
        stepOutcome = 'completed';
        const idx = currentStep ? steps.findIndex((s) => s.stepKey === currentStep.stepKey) : -1;
        nextStep = idx >= 0 ? (steps[idx + 1] ?? null) : null;
      } else {
        stepOutcome = 'sent_back';
        sentBackToStepKey = target?.stepKey ?? null;
        failMessage = `Reviewer "${stepRun.stepName}" requested changes past the limit of ${maxRounds} round(s)`;
      }
    } else {
      const idx = currentStep ? steps.findIndex((s) => s.stepKey === currentStep.stepKey) : -1;
      nextStep = idx >= 0 ? (steps[idx + 1] ?? null) : null;
    }
  } else {
    const idx = currentStep ? steps.findIndex((s) => s.stepKey === currentStep.stepKey) : -1;
    nextStep = idx >= 0 ? (steps[idx + 1] ?? null) : null;
  }

  // Atomically claim the transition so duplicate event deliveries cannot enqueue twice.
  const claimed = await db
    .update(agentWorkflowStepRun)
    .set({
      status: stepOutcome,
      output: runRow.output ?? '',
      decision,
      decisionNotes,
      sentBackToStepKey,
      inputTokens: runRow.inputTokens,
      outputTokens: runRow.outputTokens,
      finishedAt,
    })
    .where(
      and(
        eq(agentWorkflowStepRun.id, stepRun.id),
        inArray(agentWorkflowStepRun.status, ['pending', 'running']),
      ),
    )
    .returning({ id: agentWorkflowStepRun.id });
  if (claimed.length === 0) return;

  if (failMessage) {
    await db
      .update(agentWorkflowRun)
      .set({ status: 'failed', error: failMessage, finishedAt })
      .where(and(eq(agentWorkflowRun.id, wfRun.id), eq(agentWorkflowRun.status, 'running')));
    return;
  }

  if (!nextStep) {
    await db
      .update(agentWorkflowRun)
      .set({ status: 'completed', finishedAt })
      .where(and(eq(agentWorkflowRun.id, wfRun.id), eq(agentWorkflowRun.status, 'running')));
    return;
  }

  // Count prior runs of the next step in this workflow run to compute its round number.
  const [counts] = await db
    .select({
      maxSeq: sql<number>`coalesce(max(${agentWorkflowStepRun.sequence}), 0)::int`,
      priorRounds: sql<number>`count(*) filter (where ${agentWorkflowStepRun.stepKey} = ${nextStep.stepKey})::int`,
    })
    .from(agentWorkflowStepRun)
    .where(eq(agentWorkflowStepRun.workflowRunId, wfRun.id));

  const issueInfo = await loadIssueSummary(wfRun.projectId, wfRun.issueId);
  await enqueueStepRun({
    workflowRunId: wfRun.id,
    workflowName: workflow?.name ?? 'Workflow',
    projectId: wfRun.projectId,
    issueId: wfRun.issueId,
    issueIdentifier: issueInfo?.identifier ?? null,
    issueTitle: issueInfo?.title ?? null,
    triggerSummary: wfRun.triggerSummary,
    workflowInputPrompt: wfRun.inputPrompt,
    steps,
    step: nextStep,
    sequence: (counts?.maxSeq ?? stepRun.sequence) + 1,
    round: (counts?.priorRounds ?? 0) + 1,
    requestedByUserId: wfRun.requestedByUserId,
    startedByUserId: currentStep?.agentUserId ?? wfRun.startedByUserId,
    parentRunId: stepRun.agentRunId,
    previousStepName: stepRun.stepName,
    previousOutput: runRow.output ?? '',
    feedbackNotes,
  });
}

interface IssueEventPayload {
  id?: number;
  identifier?: string;
  title?: string;
  columnId?: number | null;
  typeId?: number | null;
  labelIds?: number[];
  state?: { id?: number; name?: string } | null;
  labelChange?: { added?: { id: number; name?: string }[] };
}

async function originWorkflowId(actorUserId: string | null): Promise<number | null> {
  if (!actorUserId) return null;
  const { parentRunId } = await runOrigin(actorUserId);
  if (parentRunId == null) return null;
  const [row] = await db
    .select({ workflowId: agentWorkflowRun.workflowId })
    .from(agentWorkflowStepRun)
    .innerJoin(agentWorkflowRun, eq(agentWorkflowRun.id, agentWorkflowStepRun.workflowRunId))
    .where(eq(agentWorkflowStepRun.agentRunId, parentRunId))
    .limit(1);
  return row?.workflowId ?? null;
}

async function handleIssueEvent(
  event: ProjectEvent,
  triggerType: 'issue_created' | 'status_entered' | 'label_added',
): Promise<void> {
  const candidates = await db
    .select({
      triggerId: agentWorkflowTrigger.id,
      triggerName: agentWorkflowTrigger.name,
      columnId: agentWorkflowTrigger.columnId,
      labelId: agentWorkflowTrigger.labelId,
      issueTypeId: agentWorkflowTrigger.issueTypeId,
      entryStepKey: agentWorkflowTrigger.entryStepKey,
      workflowId: agentWorkflow.id,
      teamId: project.teamId,
    })
    .from(agentWorkflowTrigger)
    .innerJoin(agentWorkflow, eq(agentWorkflow.id, agentWorkflowTrigger.workflowId))
    .innerJoin(project, eq(project.id, agentWorkflow.projectId))
    .where(
      and(
        eq(agentWorkflow.projectId, event.projectId),
        eq(agentWorkflow.status, 'active'),
        eq(agentWorkflowTrigger.type, triggerType),
        eq(agentWorkflowTrigger.enabled, true),
      ),
    );
  if (candidates.length === 0) return;

  if (await isTeamLocked(candidates[0]!.teamId)) return;

  const payloads = (await event.load()) as IssueEventPayload[];
  if (payloads.length === 0) return;

  const actorUserId = actorUserIdOf(event.actor);
  const callerWorkflowId = await originWorkflowId(actorUserId);

  for (const payload of payloads) {
    const issueId = payload?.id;
    if (typeof issueId !== 'number') continue;
    const labelIds = Array.isArray(payload.labelIds) ? payload.labelIds : [];
    const addedLabels = Array.isArray(payload.labelChange?.added) ? payload.labelChange.added : [];

    for (const candidate of candidates) {
      // Prevent a workflow from retriggering itself through its own issue edits.
      if (callerWorkflowId === candidate.workflowId) continue;
      if (candidate.issueTypeId != null && payload.typeId !== candidate.issueTypeId) continue;

      if (triggerType === 'status_entered') {
        if (candidate.columnId == null || payload.columnId !== candidate.columnId) continue;
        if (candidate.labelId != null && !labelIds.includes(candidate.labelId)) continue;
      } else if (triggerType === 'issue_created') {
        if (candidate.columnId != null && payload.columnId !== candidate.columnId) continue;
        if (candidate.labelId != null && !labelIds.includes(candidate.labelId)) continue;
      } else if (triggerType === 'label_added') {
        if (candidate.labelId == null) continue;
        if (!addedLabels.some((l) => l.id === candidate.labelId)) continue;
      }

      // Skip if this workflow is already running on the same issue.
      const [alreadyRunning] = await db
        .select({ id: agentWorkflowRun.id })
        .from(agentWorkflowRun)
        .where(
          and(
            eq(agentWorkflowRun.workflowId, candidate.workflowId),
            eq(agentWorkflowRun.issueId, issueId),
            eq(agentWorkflowRun.status, 'running'),
          ),
        )
        .limit(1);
      if (alreadyRunning) continue;

      const summary = buildIssueTriggerSummary(triggerType, payload, candidate.triggerName);
      try {
        await startWorkflowRun({
          projectId: event.projectId,
          workflowId: candidate.workflowId,
          triggerId: candidate.triggerId,
          triggerType,
          triggerSummary: summary,
          issueId,
          entryStepKey: candidate.entryStepKey,
          actorUserId,
        });
      } catch (error) {
        console.error(`[workflows] failed to start workflow ${candidate.workflowId}:`, error);
      }
    }
  }
}

function buildIssueTriggerSummary(
  triggerType: 'issue_created' | 'status_entered' | 'label_added',
  payload: IssueEventPayload,
  triggerName: string,
): string {
  const ref = payload.identifier ?? (payload.id != null ? `#${payload.id}` : 'Issue');
  if (triggerName.trim()) return `${triggerName.trim()} (${ref})`;
  if (triggerType === 'status_entered') {
    const state = payload.state?.name ? ` "${payload.state.name}"` : '';
    return `${ref} entered${state}`;
  }
  if (triggerType === 'label_added') {
    const labelName = payload.labelChange?.added?.[0]?.name;
    return labelName ? `Label "${labelName}" added to ${ref}` : `Label added to ${ref}`;
  }
  return `${ref} created`;
}

export async function handleWorkflowProjectEvent(event: ProjectEvent): Promise<void> {
  if (event.type === 'agent_run.finished') {
    const payloads = await event.load();
    await handleFinishedRuns(payloads);
    return;
  }
  if (event.type === 'issue.created') {
    await handleIssueEvent(event, 'issue_created');
  } else if (event.type === 'issue.state_changed') {
    await handleIssueEvent(event, 'status_entered');
  } else if (event.type === 'issue.label_changed') {
    await handleIssueEvent(event, 'label_added');
  }
}

// Claims due cron workflow triggers across API replicas with FOR UPDATE SKIP LOCKED
// so each scheduled tick starts exactly one workflow run.
export async function enqueueDueCronWorkflows(): Promise<number> {
  const due = await db.transaction(async (tx) => {
    const rows = await tx
      .select({
        triggerId: agentWorkflowTrigger.id,
        triggerName: agentWorkflowTrigger.name,
        cron: agentWorkflowTrigger.cron,
        entryStepKey: agentWorkflowTrigger.entryStepKey,
        workflowId: agentWorkflow.id,
        projectId: agentWorkflow.projectId,
        teamId: project.teamId,
      })
      .from(agentWorkflowTrigger)
      .innerJoin(agentWorkflow, eq(agentWorkflow.id, agentWorkflowTrigger.workflowId))
      .innerJoin(project, eq(project.id, agentWorkflow.projectId))
      .where(
        and(
          eq(agentWorkflowTrigger.type, 'cron'),
          eq(agentWorkflowTrigger.enabled, true),
          eq(agentWorkflow.status, 'active'),
          sql`${project.archivedAt} IS NULL`,
          lte(agentWorkflowTrigger.nextRunAt, sql`now()`),
        ),
      )
      .for('update', { of: agentWorkflowTrigger, skipLocked: true })
      .limit(20);

    for (const row of rows) {
      if (!row.cron) continue;
      let next: Date | null = null;
      try {
        next = nextCronRun(row.cron);
      } catch {
        next = null;
      }
      await tx
        .update(agentWorkflowTrigger)
        .set({ nextRunAt: next, lastTriggeredAt: new Date() })
        .where(eq(agentWorkflowTrigger.id, row.triggerId));
    }
    return rows;
  });

  let started = 0;
  for (const row of due) {
    if (await isTeamLocked(row.teamId)) continue;
    try {
      await startWorkflowRun({
        projectId: row.projectId,
        workflowId: row.workflowId,
        triggerId: row.triggerId,
        triggerType: 'cron',
        triggerSummary: row.triggerName.trim() || `Schedule (${row.cron ?? 'cron'})`,
        entryStepKey: row.entryStepKey,
        actorUserId: null,
      });
      started++;
    } catch (error) {
      console.error(`[workflows] failed to start scheduled workflow ${row.workflowId}:`, error);
    }
  }
  return started;
}
