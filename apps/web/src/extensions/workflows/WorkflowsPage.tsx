'use client';

import { useMemo, useState } from 'react';
import { Plus, Workflow } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import PageHeader from '@/components/common/page/PageHeader';
import { Button } from '@/components/ui/button';
import { useShell } from '@/context/shellContext';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePermissions } from '@/hooks/usePermissions';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { cn } from '@/lib/utils';
import WorkflowCanvas from './components/WorkflowCanvas';
import WorkflowEditorDialog from './components/WorkflowEditorDialog';
import WorkflowRunDialog from './components/WorkflowRunDialog';
import WorkflowRunsDock, { type DockPosition } from './components/WorkflowRunsDock';
import WorkflowToolbar from './components/WorkflowToolbar';
import {
  useAgentWorkflowsQuery,
  useCancelWorkflowRunMutation,
  useCreateWorkflowMutation,
  useDeleteWorkflowMutation,
  useRunWorkflowMutation,
  useUpdateWorkflowMutation,
  useWorkflowRunDetailQuery,
  useWorkflowRunsQuery,
  workflowKeys,
} from './workflows.service';

export default function WorkflowsPage() {
  const t = useTranslations('workflows');
  const sectionText = useSettingsSectionText()('workflows');
  const { project, onOpenIssue, onOpenRuns } = useShell();
  const { can } = usePermissions();
  const agents = useAgentDirectory().data ?? [];

  const projectKey = project?.project.ref ?? '';
  const projectId = project?.project.id ?? null;

  useDocumentTitle(titlePath(project?.project.name, sectionText.label));

  const workflowsQuery = useAgentWorkflowsQuery(projectKey || null);
  const workflows = workflowsQuery.data ?? [];

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = useMemo(
    () => workflows.find((wf) => wf.id === selectedId) ?? workflows[0] ?? null,
    [workflows, selectedId],
  );

  const runsQuery = useWorkflowRunsQuery(projectKey || null, selected?.id ?? null);
  const runs = runsQuery.data?.items ?? [];

  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const activeRunId = useMemo(
    () => runs.find((r) => r.id === selectedRunId)?.id ?? runs[0]?.id ?? null,
    [runs, selectedRunId],
  );

  const runDetailQuery = useWorkflowRunDetailQuery(
    projectKey || null,
    selected?.id ?? null,
    activeRunId,
  );
  const runDetail = runDetailQuery.data ?? null;

  const [selectedStepRunId, setSelectedStepRunId] = useState<number | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [dock, setDock] = useState<DockPosition>('bottom');
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [runningModal, setRunningModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refreshTargets = useMemo(() => {
    if (!projectKey) return [];
    const keys: readonly (readonly unknown[])[] = [
      workflowKeys.all(projectKey),
      ...(selected ? [workflowKeys.runs(projectKey, selected.id)] : []),
      ...(selected && activeRunId != null
        ? [workflowKeys.run(projectKey, selected.id, activeRunId)]
        : []),
    ];
    return keys.map((k) => [...k]);
  }, [projectKey, selected, activeRunId]);

  useLiveRefresh({
    scope: projectId != null ? `workflows:${projectId}` : null,
    targets: refreshTargets,
    enabled: projectId != null,
  });

  const createMutation = useCreateWorkflowMutation(projectKey);
  const updateMutation = useUpdateWorkflowMutation(projectKey);
  const deleteMutation = useDeleteWorkflowMutation(projectKey);
  const runMutation = useRunWorkflowMutation(projectKey);
  const cancelMutation = useCancelWorkflowRunMutation(projectKey);

  if (!project) return null;

  const canCreate = can('agent_schedules', 'create');
  const canEdit = can('agent_schedules', 'edit');
  const canDelete = can('agent_schedules', 'delete');
  const activeStepKey =
    runDetail?.steps.find((s) => s.id === selectedStepRunId)?.stepKey ??
    runDetail?.currentStepKey ??
    null;

  function handleCanvasStepClick(stepKey: string) {
    if (!runDetail) return;
    const matching = runDetail.steps.filter((s) => s.stepKey === stepKey);
    const latest = matching[matching.length - 1];
    if (latest) {
      setSelectedStepRunId(latest.id);
      setDockOpen(true);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 sm:px-6 lg:px-8">
        <PageHeader
          title={sectionText.label}
          description={selected?.description || sectionText.description}
          className="mb-4"
          actions={
            <WorkflowToolbar
              workflows={workflows}
              selected={selected}
              canCreate={canCreate}
              canEdit={canEdit}
              canDelete={canDelete}
              hasAgents={agents.length > 0}
              dockOpen={dockOpen}
              toggling={updateMutation.isPending}
              onSelect={(id) => {
                setSelectedId(id);
                setSelectedRunId(null);
                setSelectedStepRunId(null);
              }}
              onToggleStatus={(active) => {
                if (!selected) return;
                updateMutation.mutate(
                  { workflowId: selected.id, patch: { status: active ? 'active' : 'paused' } },
                  { onSuccess: () => toast.success(t('statusChanged')) },
                );
              }}
              onRun={() => setRunningModal(true)}
              onEdit={() => setEditing('edit')}
              onDelete={() => setConfirmDelete(true)}
              onNew={() => setEditing('new')}
              onToggleDock={() => setDockOpen(true)}
            />
          }
        />
      </div>

      {selected ? (
        <div
          className={cn(
            'flex min-h-0 flex-1 overflow-hidden border-t',
            dock === 'bottom' ? 'flex-col' : 'flex-row',
          )}
        >
          <div className="min-h-0 min-w-0 flex-1">
            <WorkflowCanvas
              workflow={selected}
              project={project}
              activeRun={runDetail}
              selectedStepKey={activeStepKey}
              onSelectStep={handleCanvasStepClick}
            />
          </div>

          {dockOpen && (
            <WorkflowRunsDock
              runs={runs}
              selectedRunId={activeRunId}
              runDetail={runDetail}
              selectedStepRunId={selectedStepRunId}
              dock={dock}
              canCancel={canEdit}
              canceling={cancelMutation.isPending}
              onSelectRun={(runId) => {
                setSelectedRunId(runId);
                setSelectedStepRunId(null);
              }}
              onSelectStepRun={setSelectedStepRunId}
              onDockChange={setDock}
              onClose={() => setDockOpen(false)}
              onOpenIssue={(issueId) => onOpenIssue(issueId)}
              onOpenAgentRun={(agentRunId) => onOpenRuns(agentRunId)}
              onCancelRun={(runId) => {
                cancelMutation.mutate(
                  { workflowId: selected.id, runId },
                  { onSuccess: () => toast.success(t('canceled')) },
                );
              }}
            />
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 border-t bg-muted/20 p-8 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            <Workflow className="size-5" />
          </span>
          <div className="max-w-md space-y-1">
            <p className="text-sm font-medium text-foreground">{t('noWorkflowsTitle')}</p>
            <p className="text-xs text-muted-foreground">
              {agents.length === 0 ? t('noAgentsHint') : t('noWorkflowsDescription')}
            </p>
          </div>
          {canCreate && agents.length > 0 && (
            <Button size="sm" onClick={() => setEditing('new')} className="mt-1 gap-1.5">
              <Plus className="size-4" />
              {t('newWorkflow')}
            </Button>
          )}
        </div>
      )}

      {editing && (
        <WorkflowEditorDialog
          project={project}
          agents={agents}
          initial={editing === 'edit' ? selected : null}
          saving={createMutation.isPending || updateMutation.isPending}
          onSave={async (input) => {
            if (editing === 'edit' && selected) {
              await updateMutation.mutateAsync({ workflowId: selected.id, patch: input });
              toast.success(t('updated'));
            } else {
              const created = await createMutation.mutateAsync(input);
              setSelectedId(created.id);
              setSelectedRunId(null);
              setSelectedStepRunId(null);
              toast.success(t('created'));
            }
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {runningModal && selected && (
        <WorkflowRunDialog
          projectKey={projectKey}
          workflow={selected}
          running={runMutation.isPending}
          onRun={async (input) => {
            const started = await runMutation.mutateAsync({ workflowId: selected.id, input });
            setSelectedRunId(started.id);
            setSelectedStepRunId(started.steps[0]?.id ?? null);
            setDockOpen(true);
            setRunningModal(false);
            toast.success(t('started'));
          }}
          onClose={() => setRunningModal(false)}
        />
      )}

      {confirmDelete && selected && (
        <ConfirmDialog
          title={t('deleteWorkflow')}
          confirmLabel={t('deleteWorkflow')}
          onConfirm={async () => {
            await deleteMutation.mutateAsync(selected.id);
            setSelectedId(null);
            setSelectedRunId(null);
            setConfirmDelete(false);
            toast.success(t('deleted'));
          }}
          onClose={() => setConfirmDelete(false)}
        >
          <p className="text-sm text-muted-foreground">
            {t('deleteConfirm', { name: selected.name })}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
