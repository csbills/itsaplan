'use client';

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Bot, ShieldCheck, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { WorkflowStepRole, WorkflowStepRunStatus } from '../workflows.api';
import WorkflowStatusIcon from './WorkflowStatusIcon';

export interface StepNodeData extends Record<string, unknown> {
  stepKey: string;
  index: number;
  name: string;
  agentName: string;
  role: WorkflowStepRole;
  maxRounds: number;
  runStatus: WorkflowStepRunStatus | null;
  round: number | null;
  selected: boolean;
}

export type WorkflowStepNodeType = Node<StepNodeData, 'step'>;

export default function WorkflowStepNode({ data }: NodeProps<WorkflowStepNodeType>) {
  const t = useTranslations('workflows');
  const isReviewer = data.role === 'reviewer';

  return (
    <div
      className={cn(
        'w-[228px] rounded-[10px] border bg-card px-3.5 py-2.5 shadow-xs transition-colors',
        (data.runStatus === 'running' || data.selected) && 'border-ring ring-1 ring-ring/30',
        data.runStatus === 'failed' && 'border-destructive/70',
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2 !border-border !bg-muted-foreground"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {isReviewer ? (
            <ShieldCheck className="size-3.5 shrink-0 text-amber-500" />
          ) : (
            <Bot className="size-3.5 shrink-0" />
          )}
          <span className="truncate" dir="auto">
            {data.agentName}
          </span>
        </span>
        {data.runStatus && (
          <span className="flex shrink-0 items-center gap-1">
            {data.round != null && data.round > 1 && (
              <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                R{data.round}
              </span>
            )}
            <WorkflowStatusIcon status={data.runStatus} />
          </span>
        )}
      </div>
      <p className="mt-1.5 truncate text-sm font-medium text-foreground" dir="auto">
        {data.index + 1}. {data.name}
      </p>
      {isReviewer && (
        <div className="mt-2 flex items-center gap-1.5">
          <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
            <Undo2 className="size-3 text-amber-500" />
            {t('sendBackBadge', { count: data.maxRounds })}
          </Badge>
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2 !border-border !bg-muted-foreground"
      />
      <Handle
        id="sendback-source"
        type="source"
        position={Position.Bottom}
        className="!size-2 !border-amber-500 !bg-amber-500/80"
      />
      <Handle
        id="sendback-target"
        type="target"
        position={Position.Bottom}
        className="!size-2 !border-amber-500 !bg-amber-500/80"
      />
    </div>
  );
}
