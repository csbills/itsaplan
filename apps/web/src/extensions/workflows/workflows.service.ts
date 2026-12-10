'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelWorkflowRun,
  createAgentWorkflow,
  deleteAgentWorkflow,
  getWorkflowRun,
  listAgentWorkflowOptions,
  listAgentWorkflows,
  listWorkflowRuns,
  runAgentWorkflow,
  updateAgentWorkflow,
  type AgentWorkflowInput,
  type RunWorkflowInput,
} from './workflows.api';

export const workflowKeys = {
  all: (projectKey: string) => ['agentWorkflows', projectKey] as const,
  options: (projectKey: string) => ['agentWorkflowOptions', projectKey] as const,
  runs: (projectKey: string, workflowId: number) =>
    ['agentWorkflowRuns', projectKey, workflowId] as const,
  run: (projectKey: string, workflowId: number, runId: number) =>
    ['agentWorkflowRun', projectKey, workflowId, runId] as const,
};

export function useAgentWorkflowsQuery(projectKey: string | null) {
  return useQuery({
    queryKey: workflowKeys.all(projectKey ?? ''),
    queryFn: () => listAgentWorkflows(projectKey!),
    enabled: Boolean(projectKey),
  });
}

export function useAgentWorkflowOptionsQuery(projectKey: string | null) {
  return useQuery({
    queryKey: workflowKeys.options(projectKey ?? ''),
    queryFn: () => listAgentWorkflowOptions(projectKey!),
    enabled: Boolean(projectKey),
  });
}

export function useWorkflowRunsQuery(
  projectKey: string | null,
  workflowId: number | null,
  page = 1,
  pageSize = 25,
) {
  return useQuery({
    queryKey: [...workflowKeys.runs(projectKey ?? '', workflowId ?? 0), page, pageSize],
    queryFn: () => listWorkflowRuns(projectKey!, workflowId!, { page, pageSize }),
    enabled: Boolean(projectKey) && workflowId != null,
  });
}

export function useWorkflowRunDetailQuery(
  projectKey: string | null,
  workflowId: number | null,
  runId: number | null,
) {
  return useQuery({
    queryKey: workflowKeys.run(projectKey ?? '', workflowId ?? 0, runId ?? 0),
    queryFn: () => getWorkflowRun(projectKey!, workflowId!, runId!),
    enabled: Boolean(projectKey) && workflowId != null && runId != null,
  });
}

export function useCreateWorkflowMutation(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AgentWorkflowInput) => createAgentWorkflow(projectKey, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) });
      void qc.invalidateQueries({ queryKey: workflowKeys.options(projectKey) });
    },
  });
}

export function useUpdateWorkflowMutation(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      workflowId,
      patch,
    }: {
      workflowId: number;
      patch: Partial<AgentWorkflowInput>;
    }) => updateAgentWorkflow(projectKey, workflowId, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) });
      void qc.invalidateQueries({ queryKey: workflowKeys.options(projectKey) });
    },
  });
}

export function useDeleteWorkflowMutation(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workflowId: number) => deleteAgentWorkflow(projectKey, workflowId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) });
      void qc.invalidateQueries({ queryKey: workflowKeys.options(projectKey) });
    },
  });
}

export function useRunWorkflowMutation(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workflowId, input }: { workflowId: number; input?: RunWorkflowInput }) =>
      runAgentWorkflow(projectKey, workflowId, input),
    onSuccess: (run) => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) });
      void qc.invalidateQueries({ queryKey: workflowKeys.runs(projectKey, run.workflowId) });
      qc.setQueryData(workflowKeys.run(projectKey, run.workflowId, run.id), run);
    },
  });
}

export function useCancelWorkflowRunMutation(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workflowId, runId }: { workflowId: number; runId: number }) =>
      cancelWorkflowRun(projectKey, workflowId, runId),
    onSuccess: (run) => {
      void qc.invalidateQueries({ queryKey: workflowKeys.all(projectKey) });
      void qc.invalidateQueries({ queryKey: workflowKeys.runs(projectKey, run.workflowId) });
      qc.setQueryData(workflowKeys.run(projectKey, run.workflowId, run.id), run);
    },
  });
}
