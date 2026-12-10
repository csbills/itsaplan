'use client';

import { Ban, Check, Clock, LoaderCircle, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkflowRunStatus, WorkflowStepRunStatus } from '../workflows.api';

type AnyStatus = WorkflowRunStatus | WorkflowStepRunStatus;

const ICONS: Record<AnyStatus, { Icon: typeof Check; className: string }> = {
  queued: { Icon: Clock, className: 'text-muted-foreground' },
  running: { Icon: LoaderCircle, className: 'animate-spin text-foreground' },
  completed: { Icon: Check, className: 'text-green-500' },
  sent_back: { Icon: Undo2, className: 'text-amber-500' },
  failed: { Icon: X, className: 'text-destructive' },
  canceled: { Icon: Ban, className: 'text-muted-foreground' },
};

export default function WorkflowStatusIcon({
  status,
  className,
}: {
  status: AnyStatus;
  className?: string;
}) {
  const { Icon, className: colorClass } = ICONS[status];
  return <Icon strokeWidth={2.5} className={cn('size-3.5 shrink-0', colorClass, className)} />;
}
