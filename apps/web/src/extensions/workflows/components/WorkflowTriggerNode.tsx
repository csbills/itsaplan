'use client';

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Clock, Kanban, Play, PlusCircle, Tag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { WorkflowTriggerType } from '../workflows.api';

export interface TriggerNodeData extends Record<string, unknown> {
  label: string;
  triggerType: WorkflowTriggerType;
  subtitle: string;
  color: string | null;
  enabled: boolean;
  active: boolean;
}

export type WorkflowTriggerNodeType = Node<TriggerNodeData, 'trigger'>;

const TRIGGER_ICONS: Record<WorkflowTriggerType, typeof Play> = {
  manual: Play,
  status_entered: Kanban,
  issue_created: PlusCircle,
  label_added: Tag,
  cron: Clock,
};

export default function WorkflowTriggerNode({ data }: NodeProps<WorkflowTriggerNodeType>) {
  const t = useTranslations('workflows');
  const Icon = TRIGGER_ICONS[data.triggerType];
  const typeLabel = t(`triggerTypes.${data.triggerType}`);

  return (
    <div
      className={cn(
        'w-[228px] rounded-[10px] border bg-card px-3.5 py-2.5 shadow-xs transition-colors',
        data.active && 'border-ring ring-1 ring-ring/30',
        !data.enabled && 'opacity-55',
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium">
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{typeLabel}</span>
        </span>
        {data.color && (
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: data.color }}
          />
        )}
      </div>
      <p className="mt-1.5 truncate text-sm font-medium text-foreground" dir="auto">
        {data.label || data.subtitle || typeLabel}
      </p>
      {data.label && data.subtitle && (
        <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="auto">
          {data.subtitle}
        </p>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2 !border-border !bg-muted-foreground"
      />
    </div>
  );
}
