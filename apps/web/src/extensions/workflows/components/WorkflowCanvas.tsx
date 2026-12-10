'use client';

import { useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { AgentWorkflow, WorkflowRunDetail } from '../workflows.api';
import {
  describeTriggerDetail,
  latestStepStateMap,
  resolveSendBackKey,
} from '../utils/workflowFormat';
import WorkflowStepNode from './WorkflowStepNode';
import WorkflowTriggerNode from './WorkflowTriggerNode';

const NODE_TYPES = {
  trigger: WorkflowTriggerNode,
  step: WorkflowStepNode,
};

const TRIGGER_X = 40;
const STEP_START_X = 340;
const STEP_GAP_X = 280;
const TRIGGER_GAP_Y = 112;

export default function WorkflowCanvas({
  workflow,
  project,
  activeRun,
  selectedStepKey,
  onSelectStep,
}: {
  workflow: AgentWorkflow;
  project: ProjectDetail;
  activeRun: WorkflowRunDetail | null;
  selectedStepKey: string | null;
  onSelectStep: (stepKey: string) => void;
}) {
  const t = useTranslations('workflows');

  const { nodes, edges } = useMemo(() => {
    const builtNodes: Node[] = [];
    const builtEdges: Edge[] = [];
    const stepStates = latestStepStateMap(activeRun);

    const triggers = workflow.triggers;
    const totalTriggerHeight = Math.max(0, triggers.length - 1) * TRIGGER_GAP_Y;
    const centerY = Math.max(80, totalTriggerHeight / 2 + 40);

    triggers.forEach((trigger, index) => {
      const y = centerY - totalTriggerHeight / 2 + index * TRIGGER_GAP_Y;
      const detail = describeTriggerDetail(trigger, project);
      const isRunTrigger = activeRun?.triggerId === trigger.id;
      const nodeId = `trigger-${trigger.id}`;

      builtNodes.push({
        id: nodeId,
        type: 'trigger',
        position: { x: TRIGGER_X, y },
        data: {
          label: trigger.name,
          triggerType: trigger.type,
          subtitle: detail.subtitle,
          color: detail.color,
          enabled: trigger.enabled,
          active: isRunTrigger,
        },
      });

      const entryKey = trigger.entryStepKey ?? workflow.steps[0]?.stepKey;
      if (entryKey) {
        builtEdges.push({
          id: `edge-${nodeId}-${entryKey}`,
          source: nodeId,
          target: `step-${entryKey}`,
          animated: isRunTrigger && activeRun?.status === 'running',
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 1.5 },
        });
      }
    });

    workflow.steps.forEach((step, index) => {
      const state = stepStates.get(step.stepKey);
      const nodeId = `step-${step.stepKey}`;
      builtNodes.push({
        id: nodeId,
        type: 'step',
        position: { x: STEP_START_X + index * STEP_GAP_X, y: centerY },
        data: {
          stepKey: step.stepKey,
          index,
          name: step.name,
          agentName: step.agentName,
          role: step.role,
          maxRounds: step.maxRounds,
          runStatus: state?.status ?? null,
          round: state?.round ?? null,
          selected: selectedStepKey === step.stepKey,
        },
      });

      const nextStep = workflow.steps[index + 1];
      if (nextStep) {
        builtEdges.push({
          id: `edge-step-${step.stepKey}-${nextStep.stepKey}`,
          source: nodeId,
          target: `step-${nextStep.stepKey}`,
          animated:
            state?.status === 'completed' && stepStates.get(nextStep.stepKey)?.status === 'running',
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 1.5 },
        });
      }

      const sendBackKey = resolveSendBackKey(workflow.steps, step);
      if (sendBackKey) {
        builtEdges.push({
          id: `edge-sendback-${step.stepKey}-${sendBackKey}`,
          source: nodeId,
          sourceHandle: 'sendback-source',
          target: `step-${sendBackKey}`,
          targetHandle: 'sendback-target',
          type: 'smoothstep',
          label: t('decisionSentBack'),
          labelStyle: { fontSize: 11, fontWeight: 500 },
          labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.92 },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 6,
          animated: state?.status === 'sent_back',
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: '#f59e0b',
            width: 16,
            height: 16,
          },
          style: {
            stroke: '#f59e0b',
            strokeWidth: 1.5,
            strokeDasharray: '5 4',
          },
        });
      }
    });

    return { nodes: builtNodes, edges: builtEdges };
  }, [workflow, project, activeRun, selectedStepKey, t]);

  return (
    <div dir="ltr" className="relative h-full min-h-[260px] w-full bg-sidebar">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.28, maxZoom: 1.05 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_event, node) => {
          if (node.type === 'step') {
            onSelectStep(String(node.data.stepKey));
          }
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
