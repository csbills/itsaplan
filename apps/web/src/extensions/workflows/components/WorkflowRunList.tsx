'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { WorkflowRunSummary } from '../workflows.api';
import { formatDuration } from '../utils/workflowFormat';
import WorkflowStatusIcon from './WorkflowStatusIcon';

const GROUP_LABEL = 'px-2 py-1 text-xs font-medium text-muted-foreground';

export default function WorkflowRunList({
  runs,
  selectedRunId,
  onSelectRun,
}: {
  runs: WorkflowRunSummary[];
  selectedRunId: number | null;
  onSelectRun: (runId: number) => void;
}) {
  const t = useTranslations('workflows');
  const running = runs.filter((r) => r.status === 'running');
  const history = runs.filter((r) => r.status !== 'running');

  if (runs.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-muted/20 p-4 text-center text-xs text-muted-foreground">
        {t('noRuns')}
      </div>
    );
  }

  const renderRow = (run: WorkflowRunSummary) => {
    const active = run.id === selectedRunId;
    const title = run.issueIdentifier
      ? `${run.issueIdentifier} · ${run.issueTitle ?? run.triggerSummary}`
      : run.triggerSummary || `#${run.id}`;

    return (
      <li key={run.id}>
        <button
          type="button"
          onClick={() => onSelectRun(run.id)}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs transition-colors hover:bg-muted/70',
            active && 'bg-muted font-medium text-foreground',
          )}
        >
          <WorkflowStatusIcon status={run.status} />
          <span className="min-w-0 flex-1 truncate" dir="auto">
            {title}
          </span>
          <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
            {formatDuration(run.startedAt, run.finishedAt)}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="overflow-y-auto border-e bg-muted/20 p-2">
      {running.length > 0 && (
        <div className="mb-3">
          <p className={GROUP_LABEL}>{t('runningNow')}</p>
          <ul className="mt-1 flex flex-col gap-0.5">{running.map(renderRow)}</ul>
        </div>
      )}
      {history.length > 0 && (
        <div>
          <p className={GROUP_LABEL}>{t('history')}</p>
          <ul className="mt-1 flex flex-col gap-0.5">{history.map(renderRow)}</ul>
        </div>
      )}
    </div>
  );
}
