import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

export type WorkflowTriggerType =
  | 'manual'
  | 'status_entered'
  | 'issue_created'
  | 'label_added'
  | 'cron';

export type WorkflowRunTriggerType = WorkflowTriggerType | 'action';
export type WorkflowStatus = 'active' | 'paused';
export type WorkflowStepRole = 'worker' | 'reviewer';
export type WorkflowMaxRoundsBehavior = 'fail' | 'continue';
export type WorkflowRunStatus = 'running' | 'completed' | 'failed' | 'canceled';
export type WorkflowStepRunStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'sent_back'
  | 'failed'
  | 'canceled';

export interface WorkflowTrigger {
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

export interface WorkflowTriggerInput {
  name?: string;
  type: WorkflowTriggerType;
  enabled?: boolean;
  columnId?: number | null;
  labelId?: number | null;
  issueTypeId?: number | null;
  cron?: string | null;
  prompt?: string;
  entryStepKey?: string | null;
}

export interface WorkflowStep {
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

export interface WorkflowStepInput {
  stepKey: string;
  name: string;
  agentId: number;
  prompt?: string;
  role?: WorkflowStepRole;
  sendBackToStepKey?: string | null;
  maxRounds?: number;
  onMaxRounds?: WorkflowMaxRoundsBehavior;
  continueConversation?: boolean;
}

export interface AgentWorkflow {
  id: number;
  projectId: number;
  name: string;
  description: string;
  status: WorkflowStatus;
  runningCount: number;
  lastRunStatus: WorkflowRunStatus | null;
  lastRunAt: string | null;
  triggers: WorkflowTrigger[];
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowOption {
  id: number;
  name: string;
  status: WorkflowStatus;
  stepCount: number;
}

export interface AgentWorkflowInput {
  name: string;
  description?: string;
  status?: WorkflowStatus;
  triggers?: WorkflowTriggerInput[];
  steps: WorkflowStepInput[];
}

export interface WorkflowStepRun {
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

export interface WorkflowRunSummary {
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

export interface WorkflowRunDetail extends WorkflowRunSummary {
  inputPrompt: string;
  steps: WorkflowStepRun[];
}

export interface RunWorkflowInput {
  issueId?: number | null;
  prompt?: string;
  triggerId?: number | null;
}

export const listAgentWorkflows = (projectKey: string) =>
  request<AgentWorkflow[]>(`/projects/${projectKey}/agent-workflows`);

export const listAgentWorkflowOptions = (projectKey: string) =>
  request<WorkflowOption[]>(`/projects/${projectKey}/agent-workflows/options`);

export const createAgentWorkflow = (projectKey: string, input: AgentWorkflowInput) =>
  request<AgentWorkflow>(`/projects/${projectKey}/agent-workflows`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateAgentWorkflow = (
  projectKey: string,
  workflowId: number,
  patch: Partial<AgentWorkflowInput>,
) =>
  request<AgentWorkflow>(`/projects/${projectKey}/agent-workflows/${workflowId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteAgentWorkflow = (projectKey: string, workflowId: number) =>
  request<void>(`/projects/${projectKey}/agent-workflows/${workflowId}`, { method: 'DELETE' });

export const runAgentWorkflow = (
  projectKey: string,
  workflowId: number,
  input: RunWorkflowInput = {},
) =>
  request<WorkflowRunDetail>(`/projects/${projectKey}/agent-workflows/${workflowId}/run`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const listWorkflowRuns = (projectKey: string, workflowId: number, params: PageParams) =>
  request<Page<WorkflowRunSummary>>(
    `/projects/${projectKey}/agent-workflows/${workflowId}/runs${pageQuery(params)}`,
  );

export const getWorkflowRun = (projectKey: string, workflowId: number, runId: number) =>
  request<WorkflowRunDetail>(
    `/projects/${projectKey}/agent-workflows/${workflowId}/runs/${runId}`,
  );

export const cancelWorkflowRun = (projectKey: string, workflowId: number, runId: number) =>
  request<WorkflowRunDetail>(
    `/projects/${projectKey}/agent-workflows/${workflowId}/runs/${runId}/cancel`,
    { method: 'POST' },
  );
