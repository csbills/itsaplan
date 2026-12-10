import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';

export const workflowTriggerType = t.Union([
  t.Literal('manual'),
  t.Literal('status_entered'),
  t.Literal('issue_created'),
  t.Literal('label_added'),
  t.Literal('cron'),
]);

export const workflowRunTriggerType = t.Union([
  workflowTriggerType,
  t.Literal('action'),
]);

export const workflowStatus = t.Union([t.Literal('active'), t.Literal('paused')]);

export const workflowStepRole = t.Union([t.Literal('worker'), t.Literal('reviewer')]);

export const workflowMaxRoundsBehavior = t.Union([t.Literal('fail'), t.Literal('continue')]);

export const workflowRunStatus = t.Union([
  t.Literal('running'),
  t.Literal('completed'),
  t.Literal('failed'),
  t.Literal('canceled'),
]);

export const workflowStepRunStatus = t.Union([
  t.Literal('queued'),
  t.Literal('running'),
  t.Literal('completed'),
  t.Literal('sent_back'),
  t.Literal('failed'),
  t.Literal('canceled'),
]);

export const workflowTriggerInput = t.Object({
  name: t.Optional(t.String({ maxLength: 120 })),
  type: workflowTriggerType,
  enabled: t.Optional(t.Boolean()),
  columnId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  labelId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  issueTypeId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  cron: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  prompt: t.Optional(t.String({ maxLength: 20_000 })),
  entryStepKey: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
});

export const workflowStepInput = t.Object({
  stepKey: t.String({ minLength: 1, maxLength: 64 }),
  name: t.String({ minLength: 1, maxLength: 120 }),
  agentId: t.Integer({ minimum: 1 }),
  prompt: t.Optional(t.String({ maxLength: 20_000 })),
  role: t.Optional(workflowStepRole),
  sendBackToStepKey: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  maxRounds: t.Optional(t.Integer({ minimum: 1, maximum: 10 })),
  onMaxRounds: t.Optional(workflowMaxRoundsBehavior),
  continueConversation: t.Optional(t.Boolean()),
});

export const createWorkflowBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 120 }),
  description: t.Optional(t.String({ maxLength: 2000 })),
  status: t.Optional(workflowStatus),
  triggers: t.Optional(t.Array(workflowTriggerInput, { maxItems: 10 })),
  steps: t.Array(workflowStepInput, { minItems: 1, maxItems: 20 }),
});

export const updateWorkflowBody = t.Partial(createWorkflowBody);

export const runWorkflowBody = t.Object({
  issueId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  prompt: t.Optional(t.String({ maxLength: 20_000 })),
  triggerId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
});

export const workflowParams = t.Object({
  projectKey: t.String(),
  workflowId: t.Numeric(),
});

export const workflowRunParams = t.Object({
  projectKey: t.String(),
  workflowId: t.Numeric(),
  runId: t.Numeric(),
});

export const workflowPageQuery = t.Object({
  ...pageQueryFields,
});

export const WorkflowTriggerResponse = t.Object({
  id: t.Number(),
  position: t.Number(),
  name: t.String(),
  type: workflowTriggerType,
  enabled: t.Boolean(),
  columnId: t.Nullable(t.Number()),
  labelId: t.Nullable(t.Number()),
  issueTypeId: t.Nullable(t.Number()),
  cron: t.Nullable(t.String()),
  nextRunAt: t.Nullable(t.String()),
  lastTriggeredAt: t.Nullable(t.String()),
  prompt: t.String(),
  entryStepKey: t.Nullable(t.String()),
});

export const WorkflowStepResponse = t.Object({
  id: t.Number(),
  stepKey: t.String(),
  position: t.Number(),
  name: t.String(),
  agentId: t.Number(),
  agentName: t.String(),
  agentKind: t.String(),
  prompt: t.String(),
  role: workflowStepRole,
  sendBackToStepKey: t.Nullable(t.String()),
  maxRounds: t.Number(),
  onMaxRounds: workflowMaxRoundsBehavior,
  continueConversation: t.Boolean(),
});

export const WorkflowResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  name: t.String(),
  description: t.String(),
  status: workflowStatus,
  runningCount: t.Number(),
  lastRunStatus: t.Nullable(workflowRunStatus),
  lastRunAt: t.Nullable(t.String()),
  triggers: t.Array(WorkflowTriggerResponse),
  steps: t.Array(WorkflowStepResponse),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const WorkflowOptionResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  status: workflowStatus,
  stepCount: t.Number(),
});

export const WorkflowStepRunResponse = t.Object({
  id: t.Number(),
  stepKey: t.String(),
  stepName: t.String(),
  stepRole: workflowStepRole,
  agentId: t.Nullable(t.Number()),
  agentName: t.String(),
  agentRunId: t.Nullable(t.Number()),
  sequence: t.Number(),
  round: t.Number(),
  status: workflowStepRunStatus,
  taskPrompt: t.String(),
  feedbackNotes: t.Nullable(t.String()),
  output: t.Nullable(t.String()),
  decision: t.Nullable(t.Union([t.Literal('approve'), t.Literal('send_back')])),
  decisionNotes: t.Nullable(t.String()),
  sentBackToStepKey: t.Nullable(t.String()),
  inputTokens: t.Nullable(t.Number()),
  outputTokens: t.Nullable(t.Number()),
  error: t.Nullable(t.String()),
  startedAt: t.String(),
  finishedAt: t.Nullable(t.String()),
});

export const WorkflowRunSummaryResponse = t.Object({
  id: t.Number(),
  workflowId: t.Number(),
  triggerId: t.Nullable(t.Number()),
  triggerType: workflowRunTriggerType,
  triggerSummary: t.String(),
  issueId: t.Nullable(t.Number()),
  issueIdentifier: t.Nullable(t.String()),
  issueTitle: t.Nullable(t.String()),
  startedByName: t.Nullable(t.String()),
  status: workflowRunStatus,
  currentStepKey: t.Nullable(t.String()),
  currentRound: t.Number(),
  stepRunCount: t.Number(),
  totalInputTokens: t.Number(),
  totalOutputTokens: t.Number(),
  error: t.Nullable(t.String()),
  startedAt: t.String(),
  finishedAt: t.Nullable(t.String()),
});

export const WorkflowRunDetailResponse = t.Composite([
  WorkflowRunSummaryResponse,
  t.Object({
    inputPrompt: t.String(),
    steps: t.Array(WorkflowStepRunResponse),
  }),
]);

export const WorkflowRunPageResponse = pageResponse(WorkflowRunSummaryResponse);
