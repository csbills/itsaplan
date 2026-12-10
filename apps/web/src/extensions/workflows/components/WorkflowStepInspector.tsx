'use client';

import { Bot, Copy, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { WorkflowStepRun } from '../workflows.api';
import WorkflowStatusIcon from './WorkflowStatusIcon';

const LABEL = 'text-xs font-medium text-muted-foreground';
const BOX = 'flex flex-col gap-3 rounded-lg bg-muted/50 px-3.5 py-3 text-xs';

export default function WorkflowStepInspector({
  stepRun,
  allStepRuns,
  onSelectStepRun,
  onOpenAgentRun,
}: {
  stepRun: WorkflowStepRun;
  allStepRuns: WorkflowStepRun[];
  onSelectStepRun: (stepRunId: number) => void;
  onOpenAgentRun: (agentRunId: number) => void;
}) {
  const t = useTranslations('workflows');
  const rounds = allStepRuns.filter((s) => s.stepKey === stepRun.stepKey);

  function copyOutput() {
    if (!stepRun.output) return;
    void navigator.clipboard.writeText(stepRun.output).then(() => {
      toast.success(t('copiedOutput'));
    });
  }

  return (
    <div className="flex min-w-0 flex-col overflow-hidden">
      <div className="flex h-11 shrink-0 items-center gap-3 border-b bg-muted/20 px-4 text-xs">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
          <Bot className="size-3.5" />
        </span>
        <span className="truncate font-medium text-foreground" dir="auto">
          {stepRun.agentName}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 font-medium">
          <WorkflowStatusIcon status={stepRun.status} />
          {t(`status.${stepRun.status}`)}
        </span>
        {stepRun.decision && (
          <Badge variant={stepRun.decision === 'send_back' ? 'outline' : 'secondary'}>
            {stepRun.decision === 'send_back' ? t('decisionSentBack') : t('decisionApproved')}
          </Badge>
        )}
        {rounds.length > 1 && (
          <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
            {t('round')}
            <span className="flex rounded-md bg-muted p-0.5 tabular-nums">
              {rounds.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectStepRun(r.id)}
                  className={cn(
                    'grid h-5 min-w-6 place-items-center rounded-[4px] px-1.5 transition-colors',
                    r.id === stepRun.id
                      ? 'bg-card font-medium text-foreground shadow-2xs'
                      : 'hover:text-foreground',
                  )}
                >
                  {r.round}
                </button>
              ))}
            </span>
          </span>
        )}
        <span className="ms-auto" />
        {stepRun.agentRunId != null && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground"
            onClick={() => onOpenAgentRun(stepRun.agentRunId!)}
          >
            {t('fullLog')}
            <ExternalLink className="size-3" />
          </Button>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-2 border-b px-4 py-3 xl:border-e xl:border-b-0">
          <p className={LABEL}>{t('got')}</p>
          <div className={BOX}>
            <div>
              <p className="mb-1 font-medium text-foreground">{t('task')}</p>
              <p className="whitespace-pre-wrap text-muted-foreground" dir="auto">
                {stepRun.taskPrompt || '—'}
              </p>
            </div>
            {stepRun.feedbackNotes && (
              <div className="border-t pt-2.5">
                <p className="mb-1 font-medium text-amber-600 dark:text-amber-400">{t('notes')}</p>
                <p className="whitespace-pre-wrap text-foreground" dir="auto">
                  {stepRun.feedbackNotes}
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between">
            <p className={LABEL}>{t('returned')}</p>
            {stepRun.output && (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={copyOutput}
                aria-label={t('copiedOutput')}
              >
                <Copy className="size-3.5" />
              </Button>
            )}
          </div>
          <div className={BOX}>
            {stepRun.error && (
              <p className="whitespace-pre-wrap text-destructive">{stepRun.error}</p>
            )}
            {stepRun.decisionNotes && (
              <div className="rounded-md bg-background/60 p-2 text-foreground">
                <p className="mb-1 font-medium">{t('notes')}</p>
                <p className="whitespace-pre-wrap" dir="auto">
                  {stepRun.decisionNotes}
                </p>
              </div>
            )}
            {stepRun.output && (
              <pre
                className="max-h-[260px] overflow-y-auto font-sans whitespace-pre-wrap text-foreground"
                dir="auto"
              >
                {stepRun.output}
              </pre>
            )}
            {!stepRun.output && !stepRun.error && (
              <p className="text-muted-foreground">{t('noOutputYet')}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
