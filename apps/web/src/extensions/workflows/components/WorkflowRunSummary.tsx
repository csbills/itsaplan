'use client';

import { CircleDot, Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { WorkflowRunDetail } from '../workflows.api';
import { formatDuration, formatTokens } from '../utils/workflowFormat';
import WorkflowStatusIcon from './WorkflowStatusIcon';

export default function WorkflowRunSummary({
  run,
  selectedStepRunId,
  canCancel,
  canceling,
  onSelectStepRun,
  onOpenIssue,
  onCancel,
}: {
  run: WorkflowRunDetail;
  selectedStepRunId: number | null;
  canCancel: boolean;
  canceling: boolean;
  onSelectStepRun: (stepRunId: number) => void;
  onOpenIssue: (issueId: number) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('workflows');

  return (
    <div className="flex flex-col gap-3 overflow-y-auto border-e px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted">
            <WorkflowStatusIcon status={run.status} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {t(`status.${run.status}`)} · #{run.id}
            </p>
            <p className="truncate text-xs text-muted-foreground" dir="auto">
              {run.triggerSummary || t(`triggerTypes.${run.triggerType}`)}
            </p>
          </div>
        </div>
        {run.status === 'running' && canCancel && (
          <Button
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={canceling}
            className="h-7 shrink-0 gap-1.5 text-xs"
          >
            <Square className="size-3" />
            {t('cancelRun')}
          </Button>
        )}
      </div>

      {run.issueId != null && (
        <button
          type="button"
          onClick={() => onOpenIssue(run.issueId!)}
          className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-start text-xs transition-colors hover:bg-muted"
        >
          <CircleDot className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="shrink-0 font-mono text-muted-foreground">
            {run.issueIdentifier ?? `#${run.issueId}`}
          </span>
          <span className="min-w-0 flex-1 truncate text-foreground" dir="auto">
            {run.issueTitle ?? ''}
          </span>
        </button>
      )}

      {run.error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {run.error}
        </div>
      )}

      <dl className="grid grid-cols-3 gap-3 rounded-lg bg-muted/50 px-3.5 py-2.5 text-xs">
        <div>
          <dt className="text-muted-foreground">{t('tokens')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            {formatTokens(run.totalInputTokens, run.totalOutputTokens)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('agentRuns')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{run.steps.length}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('duration')}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            {formatDuration(run.startedAt, run.finishedAt)}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-2 px-1 text-xs text-muted-foreground">
          <span className="me-auto font-medium">{t('stepsHeading')}</span>
          <span className="w-12 text-end">{t('tokens')}</span>
          <span className="w-12 text-end">{t('duration')}</span>
        </p>
        <ul className="flex flex-col gap-0.5">
          {run.steps.map((step) => {
            const active = step.id === selectedStepRunId;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStepRun(step.id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs transition-colors hover:bg-muted/70',
                    active && 'bg-muted font-medium text-foreground',
                  )}
                >
                  <WorkflowStatusIcon status={step.status} />
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {step.stepName}
                    {step.round > 1 && (
                      <span className="ms-1.5 text-[11px] text-muted-foreground">
                        (R{step.round})
                      </span>
                    )}
                  </span>
                  <span className="w-12 shrink-0 text-end tabular-nums text-[11px] text-muted-foreground">
                    {formatTokens(step.inputTokens, step.outputTokens)}
                  </span>
                  <span className="w-12 shrink-0 text-end tabular-nums text-[11px] text-muted-foreground">
                    {formatDuration(step.startedAt, step.finishedAt)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
