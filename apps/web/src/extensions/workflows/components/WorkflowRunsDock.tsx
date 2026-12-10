'use client';

import { PanelBottom, PanelRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { WorkflowRunDetail, WorkflowRunSummary } from '../workflows.api';
import WorkflowRunList from './WorkflowRunList';
import WorkflowRunSummaryView from './WorkflowRunSummary';
import WorkflowStepInspector from './WorkflowStepInspector';

export type DockPosition = 'bottom' | 'right';

export default function WorkflowRunsDock({
  runs,
  selectedRunId,
  runDetail,
  selectedStepRunId,
  dock,
  canCancel,
  canceling,
  onSelectRun,
  onSelectStepRun,
  onDockChange,
  onClose,
  onOpenIssue,
  onOpenAgentRun,
  onCancelRun,
}: {
  runs: WorkflowRunSummary[];
  selectedRunId: number | null;
  runDetail: WorkflowRunDetail | null;
  selectedStepRunId: number | null;
  dock: DockPosition;
  canCancel: boolean;
  canceling: boolean;
  onSelectRun: (runId: number) => void;
  onSelectStepRun: (stepRunId: number) => void;
  onDockChange: (next: DockPosition) => void;
  onClose: () => void;
  onOpenIssue: (issueId: number) => void;
  onOpenAgentRun: (agentRunId: number) => void;
  onCancelRun: (runId: number) => void;
}) {
  const t = useTranslations('workflows');
  const activeStepRun =
    runDetail?.steps.find((s) => s.id === selectedStepRunId) ??
    runDetail?.steps[runDetail.steps.length - 1] ??
    null;

  const summaryView = runDetail && (
    <WorkflowRunSummaryView
      run={runDetail}
      selectedStepRunId={activeStepRun?.id ?? null}
      canCancel={canCancel}
      canceling={canceling}
      onSelectStepRun={onSelectStepRun}
      onOpenIssue={onOpenIssue}
      onCancel={() => onCancelRun(runDetail.id)}
    />
  );

  const inspectorView =
    runDetail && activeStepRun ? (
      <WorkflowStepInspector
        stepRun={activeStepRun}
        allStepRuns={runDetail.steps}
        onSelectStepRun={onSelectStepRun}
        onOpenAgentRun={onOpenAgentRun}
      />
    ) : (
      <div className="flex items-center justify-center p-4 text-xs text-muted-foreground">
        {t('selectRunHint')}
      </div>
    );

  return (
    <div
      className={cn(
        'flex min-h-0 flex-col bg-card',
        dock === 'bottom'
          ? 'h-[320px] shrink-0 border-t'
          : 'h-full w-full max-w-[540px] shrink-0 border-s',
      )}
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-muted-foreground">
        <p className="me-auto text-sm font-semibold text-foreground">{t('runsHeading')}</p>
        <div className="flex gap-0.5 rounded-md bg-muted p-0.5">
          <button
            type="button"
            title={t('dockRight')}
            onClick={() => onDockChange('right')}
            className={cn(
              'grid h-[22px] w-6 place-items-center rounded-[4px]',
              dock === 'right' && 'bg-card text-foreground shadow-2xs',
            )}
          >
            <PanelRight className="size-3.5" />
          </button>
          <button
            type="button"
            title={t('dockBottom')}
            onClick={() => onDockChange('bottom')}
            className={cn(
              'grid h-[22px] w-6 place-items-center rounded-[4px]',
              dock === 'bottom' && 'bg-card text-foreground shadow-2xs',
            )}
          >
            <PanelBottom className="size-3.5" />
          </button>
        </div>
        <Button variant="ghost" size="icon-xs" onClick={onClose} title={t('hideRuns')}>
          <X className="size-3.5" />
        </Button>
      </div>

      <div
        className={cn(
          'grid min-h-0 flex-1 overflow-hidden',
          dock === 'bottom'
            ? 'grid-cols-1 md:grid-cols-[240px_320px_minmax(0,1fr)]'
            : 'grid-cols-1 grid-rows-[160px_minmax(0,1fr)]',
        )}
      >
        <WorkflowRunList
          runs={runs}
          selectedRunId={selectedRunId}
          onSelectRun={onSelectRun}
        />

        {!runDetail && (
          <div className="col-span-full flex items-center justify-center p-6 text-xs text-muted-foreground md:col-span-2">
            {t('selectRunHint')}
          </div>
        )}

        {runDetail && dock === 'bottom' && (
          <>
            {summaryView}
            {inspectorView}
          </>
        )}

        {runDetail && dock === 'right' && (
          <div className="flex min-h-0 flex-col overflow-y-auto">
            {summaryView}
            {activeStepRun && <div className="border-t">{inspectorView}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
