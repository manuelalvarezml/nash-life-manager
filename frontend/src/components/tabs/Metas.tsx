import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchLifeDomains,
  fetchLifeWheelHistory,
  fetchGoals,
  fetchGoalsSummary,
  fetchGoalsGraph,
  fetchLatestGoalReview,
  saveDiscoveredGoal,
  updateGoalDiscoveryProposal,
  createGoalRelation,
  deleteGoalRelation,
  rateDomains,
  createGoal,
  updateGoal,
  deleteGoal,
  type LifeDomain,
  type LifeWheelSnapshot,
  type Goal,
  type GoalGraphEdge,
  type GoalNodeType,
  type GoalsSummary,
  type DiscoverySession,
  type ExtractedGoal,
  type ExtractedGoalRelation,
} from '../../api';
import { GoalDiscovery } from '../GoalDiscovery';

const HORIZON_LABELS: Record<string, string> = {
  life: 'Vida',
  annual: 'Anual',
  quarterly: 'Trimestral',
  monthly: 'Mensual',
  weekly: 'Semanal',
};

const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  completed: 'Completada',
  abandoned: 'Abandonada',
  paused: 'Pausada',
};

const MOTIVATION_LABELS: Record<string, { label: string; color: string }> = {
  external: { label: 'Externa', color: 'var(--nash-text-muted)' },
  introjected: { label: 'Introyectada', color: 'var(--nash-warning)' },
  identified: { label: 'Identificada', color: 'var(--nash-teal)' },
  intrinsic: { label: 'Intrinseca', color: 'var(--nash-success)' },
};

interface GoalEditDraft {
  node_type: GoalNodeType;
  title: string;
  description: string;
  why_matters: string;
  domain_code: string;
  domain_tags_input: string;
  horizon: string;
  start_date: string;
  target_date: string;
  cadence_text: string;
  time_cost_min: string;
  energy_cost: string;
  attention_cost: string;
  status: Goal['status'];
  progress_pct: number;
  motivation_type: string;
  importance: string;
  difficulty: string;
  commitment: string;
  specificity: string;
  locus_of_control: string;
  nash_opinion: string;
  coherence_score: string;
  conflicts_json: string;
  synergies_json: string;
  priority_rank: string;
}

type GoalsWorkspaceView = 'map' | 'review' | 'wheel' | 'list';
type GraphRelationFilter = 'all' | 'hierarchy' | 'dependence' | 'affinity' | 'conflict';

interface GoalGraphNodePosition {
  x: number;
  y: number;
  width: number;
  height: number;
  titleLines: string[];
}

const NODE_TYPE_LABELS: Record<GoalNodeType, string> = {
  identity: 'Identity',
  goal: 'Goal',
  system: 'System',
  action: 'Action',
};

const NODE_TYPE_ICONS: Record<GoalNodeType, string> = {
  identity: '◎',
  goal: '◆',
  system: '⚙',
  action: '→',
};

const RELATION_OPTIONS = [
  { value: 'requires', label: 'Requiere' },
  { value: 'drives', label: 'Impulsa' },
  { value: 'reinforces', label: 'Refuerza' },
  { value: 'conflicts_with', label: 'Conflicto' },
  { value: 'costs', label: 'Costo' },
  { value: 'depends_on', label: 'Dependencia (legacy)' },
  { value: 'synergy', label: 'Afinidad (legacy)' },
  { value: 'supports', label: 'Apoya' },
  { value: 'blocks', label: 'Bloquea' },
  { value: 'related', label: 'Relacionada' },
] as const;

const RELATION_LABELS: Record<string, string> = {
  parent_child: 'Jerarquía',
  requires: 'Requiere',
  drives: 'Impulsa',
  reinforces: 'Refuerza',
  costs: 'Costo',
  related: 'Relacionada',
  supports: 'Apoya',
  depends_on: 'Depende de',
  conflicts_with: 'Conflicto',
  synergy: 'Sinergia',
  blocks: 'Bloquea',
};

const EDGE_CATEGORY_LABELS = {
  dependence: 'Dependencia',
  affinity: 'Afinidad',
  conflict: 'Conflicto',
} as const;

const EDGE_CATEGORY_COLORS = {
  dependence: '#7e5e9d',
  affinity: '#688331',
  conflict: '#b94f52',
} as const;

const GRAPH_RELATION_FILTERS: Array<{ value: GraphRelationFilter; label: string }> = [
  { value: 'all', label: 'Todo' },
  { value: 'hierarchy', label: 'Jerarquía' },
  { value: 'dependence', label: 'Dependencias' },
  { value: 'affinity', label: 'Afinidades' },
  { value: 'conflict', label: 'Conflictos' },
];

function getEdgeCategory(edge: GoalGraphEdge): 'dependence' | 'affinity' | 'conflict' {
  if (edge.relation_type === 'parent_child' || edge.relation_type === 'depends_on' || edge.relation_type === 'requires') return 'dependence';
  if (edge.relation_type === 'conflicts_with' || edge.relation_type === 'blocks' || edge.relation_type === 'costs') return 'conflict';
  return 'affinity';
}

function getColorByChildCount(childrenCount: number): string {
  if (childrenCount >= 5) return '#688331';
  if (childrenCount >= 3) return '#91b956';
  if (childrenCount >= 1) return '#a9f54b';
  return '#cbabff';
}

function wrapGraphTitle(title: string, maxChars = 29): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['Sin titulo'];

  const lines: string[] = [];
  let current = '';
  words.forEach((word) => {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      return;
    }
    if (current) lines.push(current);
    current = word;
  });
  if (current) lines.push(current);
  return lines;
}

function parseDomainTagsInput(raw: string): string[] {
  return raw
    .replace(/,/g, '|')
    .split('|')
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
}

function nodeSupportsHorizon(nodeType: GoalNodeType): boolean {
  return nodeType === 'goal' || nodeType === 'system';
}

function nodeRequiresHorizon(nodeType: GoalNodeType): boolean {
  return nodeType === 'goal';
}

function nodeSupportsCadence(nodeType: GoalNodeType): boolean {
  return nodeType === 'system';
}

function nodeSupportsActionCosts(nodeType: GoalNodeType): boolean {
  return nodeType === 'action';
}

function formatDiscoveryDate(value: string) {
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(`${value.replace(' ', 'T')}Z`));
}

function goalProposalKey(goal: Pick<ExtractedGoal, 'node_type' | 'title'>) {
  return `${goal.node_type || 'goal'}|${goal.title.trim().toLowerCase()}`;
}

function sortProposedGoalsParentsFirst(goals: ExtractedGoal[]) {
  const byTitle = new Map(goals.map((goal) => [goal.title.trim().toLowerCase(), goal]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: ExtractedGoal[] = [];

  const visit = (goal: ExtractedGoal) => {
    const key = goalProposalKey(goal);
    if (visited.has(key) || visiting.has(key)) return;
    visiting.add(key);
    const parent = goal.parent_title ? byTitle.get(goal.parent_title.trim().toLowerCase()) : undefined;
    if (parent) visit(parent);
    visiting.delete(key);
    visited.add(key);
    ordered.push(goal);
  };

  goals.forEach(visit);
  return ordered;
}

function ReviewProposalGraph({
  nodes,
  relations,
  onEdit,
}: {
  nodes: ExtractedGoal[];
  relations: ExtractedGoalRelation[];
  onEdit: (goal: ExtractedGoal) => void;
}) {
  const layout = useMemo(() => {
    const types: GoalNodeType[] = ['identity', 'goal', 'system', 'action'];
    const cardWidth = 360;
    const columnGap = 54;
    const columnWidth = cardWidth + columnGap;
    const startX = 30;
    const startY = 92;
    const rowGap = 22;
    const grouped = types.map((type, column) => ({
      type,
      column,
      nodes: nodes.filter((goal) => (goal.node_type || 'goal') === type),
    }));
    const width = startX * 2 + types.length * cardWidth + (types.length - 1) * columnGap;
    const positions = new Map<string, { x: number; y: number; width: number; height: number; titleLines: string[]; goal: ExtractedGoal }>();
    let height = 620;

    grouped.forEach((group) => {
      let nextY = startY;
      group.nodes.forEach((goal) => {
        const titleLines = wrapGraphTitle(goal.title, 30);
        const cardHeight = Math.max(96, 56 + titleLines.length * 24);
        positions.set(goal.title.trim().toLowerCase(), {
          x: startX + group.column * columnWidth,
          y: nextY,
          width: cardWidth,
          height: cardHeight,
          titleLines,
          goal,
        });
        nextY += cardHeight + rowGap;
        height = Math.max(height, nextY + 42);
      });
    });

    return { width, height, cardWidth, columnWidth, grouped, positions };
  }, [nodes]);

  const edgePath = (sourceTitle: string, targetTitle: string) => {
    const source = layout.positions.get(sourceTitle.trim().toLowerCase());
    const target = layout.positions.get(targetTitle.trim().toLowerCase());
    if (!source || !target) return null;
    const x1 = source.x + source.width;
    const y1 = source.y + source.height / 2;
    const x2 = target.x;
    const y2 = target.y + target.height / 2;
    const bend = Math.max(36, Math.abs(x2 - x1) * 0.42);
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
  };

  return (
    <div className="nash-review-graph-shell">
      <div className="nash-review-graph-legend">
        <span><i className="is-parent" /> Jerarquía</span>
        <span><i className="is-affinity" /> Apoyo</span>
        <span><i className="is-conflict" /> Tensión</span>
        <small>Selecciona un nodo para editarlo o aprobarlo.</small>
      </div>
      <div className="nash-review-graph-scroll">
        <svg style={{ minWidth: layout.width }} viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label="Grafo de la propuesta de metas">
          <defs>
            <marker id="review-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>

          {layout.grouped.map((group, index) => (
            <g key={group.type}>
              <text x={40 + index * layout.columnWidth} y="42" className="nash-review-graph-index">0{index + 1}</text>
              <text x={68 + index * layout.columnWidth} y="43" className="nash-review-graph-heading">{NODE_TYPE_LABELS[group.type]}</text>
              <text x={layout.cardWidth + 16 + index * layout.columnWidth} y="43" className="nash-review-graph-count">{group.nodes.length}</text>
              <line x1={30 + index * layout.columnWidth} x2={30 + layout.cardWidth + index * layout.columnWidth} y1="62" y2="62" className="nash-review-graph-divider" />
            </g>
          ))}

          {nodes.map((goal) => {
            if (!goal.parent_title) return null;
            const path = edgePath(goal.parent_title, goal.title);
            return path ? <path key={`parent-${goal.title}`} d={path} className="nash-review-graph-edge is-parent" /> : null;
          })}

          {relations.map((relation, index) => {
            const path = edgePath(relation.source_title, relation.target_title);
            if (!path) return null;
            const conflict = ['conflicts_with', 'blocks', 'costs'].includes(relation.relation_type);
            return (
              <path
                key={`${relation.source_title}-${relation.target_title}-${index}`}
                d={path}
                className={`nash-review-graph-edge ${conflict ? 'is-conflict' : 'is-affinity'}`}
              >
                <title>{RELATION_LABELS[relation.relation_type] || relation.relation_type}: {relation.note || ''}</title>
              </path>
            );
          })}

          {nodes.map((goal) => {
            const position = layout.positions.get(goal.title.trim().toLowerCase());
            if (!position) return null;
            const type = goal.node_type || 'goal';
            return (
              <g
                key={goalProposalKey(goal)}
                className={`nash-review-graph-node is-${type}`}
                role="button"
                tabIndex={0}
                onClick={() => onEdit(goal)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onEdit(goal);
                }}
              >
                <rect x={position.x} y={position.y} width={position.width} height={position.height} rx="15" />
                <text x={position.x + 15} y={position.y + 27} className="nash-review-graph-type">{NODE_TYPE_ICONS[type]} {HORIZON_LABELS[goal.horizon || ''] || 'Sin horizonte'}</text>
                <text x={position.x + 15} y={position.y + 56} className="nash-review-graph-title">
                  {position.titleLines.map((line, index) => (
                    <tspan key={`${goalProposalKey(goal)}-${index}`} x={position.x + 15} dy={index === 0 ? 0 : 24}>
                      {line}
                    </tspan>
                  ))}
                </text>
                <title>{goal.title}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function GoalReviewWorkspace({
  session,
  savedGoals,
  domains,
  onChanged,
  onStart,
}: {
  session: DiscoverySession | null;
  savedGoals: Goal[];
  domains: LifeDomain[];
  onChanged: () => Promise<void>;
  onStart: () => void;
}) {
  const [reviewMode, setReviewMode] = useState<'board' | 'graph'>('board');
  const [draftGoals, setDraftGoals] = useState<ExtractedGoal[]>(session?.extracted_goals || []);
  const [draftRelations, setDraftRelations] = useState<ExtractedGoalRelation[]>(session?.extracted_relations || []);
  const [editingGoalKey, setEditingGoalKey] = useState<string | null>(null);
  const [goalDraft, setGoalDraft] = useState<ExtractedGoal | null>(null);
  const [editingRelationIndex, setEditingRelationIndex] = useState<number | null>(null);
  const [relationDraft, setRelationDraft] = useState<ExtractedGoalRelation | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    setDraftGoals(session?.extracted_goals || []);
    setDraftRelations(session?.extracted_relations || []);
    setEditingGoalKey(null);
    setGoalDraft(null);
    setEditingRelationIndex(null);
    setRelationDraft(null);
  }, [session]);

  const proposalCandidates = useMemo(() => {
    const byTitle = new Map<string, ExtractedGoal | Goal>();
    [...draftGoals, ...savedGoals].forEach((goal) => {
      const key = goal.title.trim().toLowerCase();
      if (!byTitle.has(key)) byTitle.set(key, goal);
    });
    return Array.from(byTitle.values());
  }, [draftGoals, savedGoals]);

  const openGoalEditor = (goal: ExtractedGoal) => {
    setEditingGoalKey(goalProposalKey(goal));
    setGoalDraft({ ...goal, node_type: goal.node_type || 'goal' });
    setReviewError(null);
    setReviewNotice(null);
  };

  const saveProposalDraft = async (
    nextGoals: ExtractedGoal[],
    nextRelations: ExtractedGoalRelation[],
    successMessage: string,
  ) => {
    if (!session) return false;
    setSavingDraft(true);
    setReviewError(null);
    try {
      const result = await updateGoalDiscoveryProposal(session.id, nextGoals, nextRelations);
      if (!result.ok || !result.session) {
        setReviewError(result.error || 'No se pudo guardar el borrador.');
        return false;
      }
      setDraftGoals(result.session.extracted_goals);
      setDraftRelations(result.session.extracted_relations);
      setReviewNotice(successMessage);
      return true;
    } catch {
      setReviewError('No se pudo guardar el borrador.');
      return false;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSaveGoalDraft = async () => {
    if (!goalDraft || !editingGoalKey) return;
    const title = goalDraft.title.trim();
    if (!title) {
      setReviewError('El nodo necesita un título.');
      return;
    }

    const oldGoal = draftGoals.find((goal) => goalProposalKey(goal) === editingGoalKey);
    if (!oldGoal) return;
    const oldTitle = oldGoal.title.trim().toLowerCase();
    const nextType = goalDraft.node_type || 'goal';
    const normalizedGoal: ExtractedGoal = {
      ...goalDraft,
      node_type: nextType,
      title,
      parent_title: goalDraft.parent_title?.trim() || null,
      horizon: nodeSupportsHorizon(nextType)
        ? (goalDraft.horizon || (nextType === 'goal' ? 'quarterly' : null))
        : null,
      cadence_text: nodeSupportsCadence(nextType) ? goalDraft.cadence_text?.trim() || undefined : undefined,
      time_cost_min: nodeSupportsActionCosts(nextType) ? goalDraft.time_cost_min : undefined,
      energy_cost: nodeSupportsActionCosts(nextType) ? goalDraft.energy_cost : undefined,
      attention_cost: nodeSupportsActionCosts(nextType) ? goalDraft.attention_cost : undefined,
      description: goalDraft.description?.trim() || undefined,
      why_matters: goalDraft.why_matters?.trim() || undefined,
      nash_opinion: goalDraft.nash_opinion?.trim() || undefined,
    };
    const nextGoals = draftGoals.map((goal) => {
      if (goalProposalKey(goal) === editingGoalKey) return normalizedGoal;
      if (goal.parent_title?.trim().toLowerCase() === oldTitle) return { ...goal, parent_title: title };
      return goal;
    });
    const nextRelations = draftRelations.map((relation) => ({
      ...relation,
      source_title: relation.source_title.trim().toLowerCase() === oldTitle ? title : relation.source_title,
      target_title: relation.target_title.trim().toLowerCase() === oldTitle ? title : relation.target_title,
    }));

    const saved = await saveProposalDraft(nextGoals, nextRelations, 'Cambios guardados en la propuesta.');
    if (saved) {
      setEditingGoalKey(null);
      setGoalDraft(null);
    }
  };

  const handleDiscardGoal = async () => {
    if (!goalDraft || !editingGoalKey) return;
    if (!confirm(`¿Descartar la propuesta "${goalDraft.title}"?`)) return;
    const discardedTitle = goalDraft.title.trim().toLowerCase();
    const nextGoals = draftGoals.filter((goal) => goalProposalKey(goal) !== editingGoalKey);
    const nextRelations = draftRelations.filter((relation) =>
      relation.source_title.trim().toLowerCase() !== discardedTitle
      && relation.target_title.trim().toLowerCase() !== discardedTitle,
    );
    const saved = await saveProposalDraft(nextGoals, nextRelations, 'Propuesta descartada.');
    if (saved) {
      setEditingGoalKey(null);
      setGoalDraft(null);
    }
  };

  const openRelationEditor = (relation: ExtractedGoalRelation) => {
    const index = draftRelations.findIndex((candidate) =>
      candidate.source_title === relation.source_title
      && candidate.target_title === relation.target_title
      && candidate.relation_type === relation.relation_type,
    );
    if (index < 0) return;
    setEditingRelationIndex(index);
    setRelationDraft({ ...relation });
    setReviewError(null);
    setReviewNotice(null);
  };

  const handleSaveRelationDraft = async () => {
    if (!relationDraft || editingRelationIndex == null) return;
    if (!relationDraft.source_title || !relationDraft.target_title) {
      setReviewError('La relación necesita un origen y un destino.');
      return;
    }
    const nextRelations = draftRelations.map((relation, index) =>
      index === editingRelationIndex ? { ...relationDraft, note: relationDraft.note?.trim() || undefined } : relation,
    );
    const saved = await saveProposalDraft(draftGoals, nextRelations, 'Relación guardada en la propuesta.');
    if (saved) {
      setEditingRelationIndex(null);
      setRelationDraft(null);
    }
  };

  const handleDiscardRelation = async () => {
    if (!relationDraft || editingRelationIndex == null) return;
    if (!confirm('¿Descartar esta relación propuesta?')) return;
    const nextRelations = draftRelations.filter((_, index) => index !== editingRelationIndex);
    const saved = await saveProposalDraft(draftGoals, nextRelations, 'Relación descartada.');
    if (saved) {
      setEditingRelationIndex(null);
      setRelationDraft(null);
    }
  };

  const approveProposedGoals = async (requestedGoals: ExtractedGoal[], all: boolean) => {
    if (!session || requestedGoals.length === 0) return;
    if (all) {
      setApprovingAll(true);
    } else {
      setApprovingKey(goalProposalKey(requestedGoals.at(-1)!));
    }
    setReviewError(null);
    setReviewNotice(null);

    const savedKeys = new Set(savedGoals.map(goalProposalKey));
    const proposedByTitle = new Map(draftGoals.map((goal) => [goal.title.trim().toLowerCase(), goal]));
    const withParents: ExtractedGoal[] = [];
    const included = new Set<string>();
    const includeWithParents = (goal: ExtractedGoal) => {
      const key = goalProposalKey(goal);
      if (included.has(key) || savedKeys.has(key)) return;
      const parent = goal.parent_title ? proposedByTitle.get(goal.parent_title.trim().toLowerCase()) : undefined;
      if (parent) includeWithParents(parent);
      included.add(key);
      withParents.push(goal);
    };
    requestedGoals.forEach(includeWithParents);

    const ordered = sortProposedGoalsParentsFirst(withParents);
    const approvedGoals = [...savedGoals];
    let approvedCount = 0;

    try {
      for (const goal of ordered) {
        const result = await saveDiscoveredGoal(session.id, goal);
        if (!result.ok || !result.goal) {
          throw new Error(result.error || `No se pudo aprobar "${goal.title}".`);
        }
        approvedGoals.push(result.goal);
        approvedCount += 1;
      }

      const byTitle = new Map(approvedGoals.map((goal) => [goal.title.trim().toLowerCase(), goal]));
      for (const relation of draftRelations) {
        const source = byTitle.get(relation.source_title.trim().toLowerCase());
        const target = byTitle.get(relation.target_title.trim().toLowerCase());
        if (!source || !target) continue;
        const relationResult = await createGoalRelation({
          source_goal_id: source.id,
          target_goal_id: target.id,
          relation_type: relation.relation_type,
          note: relation.note,
        });
        if (!relationResult.ok) {
          throw new Error(relationResult.error || 'No se pudo aprobar una relación de la propuesta.');
        }
      }

      await onChanged();
      setEditingGoalKey(null);
      setGoalDraft(null);
      setReviewNotice(
        all
          ? `${approvedCount} nodos aprobados. La jerarquía y las relaciones listas ya están en tu mapa.`
          : approvedCount > 1
            ? `Nodo aprobado junto con ${approvedCount - 1} ${approvedCount === 2 ? 'padre necesario' : 'padres necesarios'}.`
            : 'Nodo aprobado y añadido a tu mapa.',
      );
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'No se pudo completar la aprobación.');
      await onChanged();
    } finally {
      setApprovingKey(null);
      setApprovingAll(false);
    }
  };

  const review = useMemo(() => {
    if (!session) return null;

    const saved = new Set(savedGoals.map((goal) => `${goal.node_type}|${goal.title.trim().toLowerCase()}`));
    const nodes = draftGoals.filter((goal) => {
      const type = goal.node_type || 'goal';
      return !saved.has(`${type}|${goal.title.trim().toLowerCase()}`);
    });
    const proposedTitles = new Set(nodes.map((goal) => goal.title.trim().toLowerCase()));
    const savedTitles = new Set(savedGoals.map((goal) => goal.title.trim().toLowerCase()));
    const connectedTitles = new Set<string>();

    draftRelations.forEach((relation) => {
      connectedTitles.add(relation.source_title.trim().toLowerCase());
      connectedTitles.add(relation.target_title.trim().toLowerCase());
    });
    nodes.forEach((goal) => {
      if (goal.parent_title) {
        connectedTitles.add(goal.title.trim().toLowerCase());
        connectedTitles.add(goal.parent_title.trim().toLowerCase());
      }
    });

    const groups = (['identity', 'goal', 'system', 'action'] as GoalNodeType[]).map((type) => ({
      type,
      nodes: nodes.filter((goal) => (goal.node_type || 'goal') === type),
    }));
    const tensions = draftRelations.filter((relation) =>
      ['conflicts_with', 'blocks', 'costs'].includes(relation.relation_type),
    );
    const unresolvedParents = nodes.filter((goal) => {
      if (!goal.parent_title) return false;
      const title = goal.parent_title.trim().toLowerCase();
      return !proposedTitles.has(title) && !savedTitles.has(title);
    });
    const missingParents = nodes.filter((goal) =>
      (goal.node_type || 'goal') !== 'identity' && !goal.parent_title && !goal.parent_goal_id,
    );
    const systemsWithoutCadence = nodes.filter((goal) => goal.node_type === 'system' && !goal.cadence_text);
    const goalsWithoutWhy = nodes.filter((goal) => (goal.node_type || 'goal') === 'goal' && !goal.why_matters);
    const isolatedNodes = nodes.filter((goal) => !connectedTitles.has(goal.title.trim().toLowerCase()));
    const suggestions = Array.from(new Set(nodes.map((goal) => goal.nash_opinion?.trim()).filter(Boolean))) as string[];

    return {
      nodes,
      groups,
      tensions,
      suggestions,
      findings: [
        { label: 'Sin padre', count: missingParents.length, detail: 'Necesitan una posición clara dentro del plan.' },
        { label: 'Padre dudoso', count: unresolvedParents.length, detail: 'La jerarquía apunta a un nodo que aún no existe.' },
        { label: 'Sin cadencia', count: systemsWithoutCadence.length, detail: 'Sistemas todavía sin ritmo concreto.' },
        { label: 'Sin porqué', count: goalsWithoutWhy.length, detail: 'Metas que necesitan una razón explícita.' },
        { label: 'Aislados', count: isolatedNodes.length, detail: 'Nodos todavía sin relación con el resto.' },
      ].filter((finding) => finding.count > 0),
    };
  }, [draftGoals, draftRelations, savedGoals, session]);

  if (!session || !review) {
    return (
      <section className="nash-goals-review-empty">
        <h2>Sin propuestas pendientes.</h2>
        <button type="button" className="nash-goals-talk" onClick={onStart}>Crear propuesta</button>
      </section>
    );
  }

  return (
    <section className="nash-goals-review">
      <header className="nash-goals-review-header">
        <div>
          <span className="nash-kicker">Propuesta recuperada / {formatDiscoveryDate(session.started_at)}</span>
          <h2>{review.nodes.length} nodos esperan tu revisión.</h2>
          <p>
            La conversación y sus relaciones siguen guardadas. Ninguno de estos nodos entra al mapa final hasta que lo apruebes.
          </p>
        </div>
        <div className="nash-review-view-switch" role="group" aria-label="Vista de la propuesta">
          <button
            type="button"
            className={reviewMode === 'board' ? 'is-active' : ''}
            onClick={() => setReviewMode('board')}
          >
            Tablero
          </button>
          <button
            type="button"
            className={reviewMode === 'graph' ? 'is-active' : ''}
            onClick={() => setReviewMode('graph')}
          >
            Grafo
          </button>
        </div>
      </header>

      <div className="nash-goals-review-stats" aria-label="Estado de la propuesta">
        <span><strong>{review.nodes.length}</strong> pendientes</span>
        <span><strong>{draftRelations.length}</strong> relaciones</span>
        <span><strong>{review.tensions.length}</strong> tensiones</span>
        <span><strong>{session.messages.length}</strong> mensajes guardados</span>
      </div>

      <div className="nash-review-actions-bar">
        <div aria-live="polite">
          {reviewError && <p className="is-error">{reviewError}</p>}
          {!reviewError && reviewNotice && <p className="is-success">{reviewNotice}</p>}
          {!reviewError && !reviewNotice && <p>Edita y guarda el borrador, o aprueba solo lo que ya representa bien tu intención.</p>}
        </div>
        <button
          type="button"
          onClick={() => {
            if (confirm(`¿Aprobar los ${review.nodes.length} nodos pendientes y sus relaciones listas?`)) {
              void approveProposedGoals(review.nodes, true);
            }
          }}
          disabled={approvingAll || review.nodes.length === 0}
        >
          {approvingAll ? 'Aprobando...' : `Aprobar todo (${review.nodes.length})`}
        </button>
      </div>

      {reviewMode === 'board' ? (
      <>
      <div className="nash-goals-review-focus">
        <article className="nash-review-tensions">
          <span className="nash-kicker">Resolver primero</span>
          <h3>Tensiones</h3>
          {review.tensions.length === 0 ? (
            <p>No hay conflictos explícitos. Nash puede buscar tensiones implícitas cuando continúes la revisión.</p>
          ) : (
            review.tensions.map((relation, index) => (
              <div key={`${relation.source_title}-${relation.target_title}-${index}`}>
                <strong>{relation.source_title}</strong>
                <span>{RELATION_LABELS[relation.relation_type] || relation.relation_type}</span>
                <strong>{relation.target_title}</strong>
                {relation.note && <p>{relation.note}</p>}
                <button type="button" onClick={() => openRelationEditor(relation)}>Editar tensión</button>
              </div>
            ))
          )}
        </article>

        <article className="nash-review-findings">
          <span className="nash-kicker">Mejorar el plan</span>
          <h3>Huecos de estructura</h3>
          {review.findings.length === 0 ? (
            <p>La estructura básica está completa. Queda validar prioridades y compatibilidad.</p>
          ) : (
            review.findings.map((finding) => (
              <div key={finding.label}>
                <strong>{finding.count}</strong>
                <span>{finding.label}</span>
                <p>{finding.detail}</p>
              </div>
            ))
          )}
        </article>

        <article className="nash-review-suggestions">
          <span className="nash-kicker">Lectura de Nash</span>
          <h3>Sugerencias</h3>
          {review.suggestions.length === 0 ? (
            <p>Continúa la conversación para convertir observaciones en decisiones concretas.</p>
          ) : (
            <div>
              {review.suggestions.slice(0, 5).map((suggestion) => <p key={suggestion}>{suggestion}</p>)}
            </div>
          )}
        </article>
      </div>

      <div className="nash-review-board">
        {review.groups.map((group, groupIndex) => (
          <section key={group.type} className={`nash-review-lane is-${group.type}`}>
            <header>
              <span>0{groupIndex + 1}</span>
              <h3>{NODE_TYPE_LABELS[group.type]}</h3>
              <strong>{group.nodes.length}</strong>
            </header>
            <div>
              {group.nodes.length === 0 && <p className="nash-review-lane-empty">Nada propuesto todavía.</p>}
              {group.nodes.map((goal: ExtractedGoal, index) => (
                <article key={`${goal.title}-${index}`}>
                  <span>{NODE_TYPE_ICONS[group.type]} {goal.horizon ? HORIZON_LABELS[goal.horizon] : 'Sin horizonte'}</span>
                  <h4>{goal.title}</h4>
                  {goal.parent_title && <p className="nash-review-parent">↳ {goal.parent_title}</p>}
                  {goal.why_matters && <p>{goal.why_matters}</p>}
                  {goal.cadence_text && <small>{goal.cadence_text}</small>}
                  <div className="nash-review-card-actions">
                    <button type="button" onClick={() => openGoalEditor(goal)}>Editar</button>
                    <button
                      type="button"
                      className="is-approve"
                      onClick={() => approveProposedGoals([goal], false)}
                      disabled={approvingKey === goalProposalKey(goal) || approvingAll}
                    >
                      {approvingKey === goalProposalKey(goal) ? 'Aprobando...' : 'Aprobar'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      </>
      ) : (
        <ReviewProposalGraph
          nodes={review.nodes}
          relations={draftRelations}
          onEdit={openGoalEditor}
        />
      )}

      {goalDraft && (
        <div className="nash-review-editor-backdrop" role="presentation">
          <section className="nash-review-editor" role="dialog" aria-modal="true" aria-labelledby="review-editor-title">
            <header>
              <div>
                <span className="nash-kicker">Borrador / todavía no aprobado</span>
                <h3 id="review-editor-title">Editar propuesta</h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar editor"
                onClick={() => {
                  setEditingGoalKey(null);
                  setGoalDraft(null);
                  setReviewError(null);
                }}
              >
                ×
              </button>
            </header>

            <div className="nash-review-editor-fields">
              <label>
                <span>Tipo</span>
                <select
                  value={goalDraft.node_type || 'goal'}
                  onChange={(event) => setGoalDraft({ ...goalDraft, node_type: event.target.value as GoalNodeType })}
                >
                  {Object.entries(NODE_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{NODE_TYPE_ICONS[value as GoalNodeType]} {label}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>Padre</span>
                <select
                  value={goalDraft.parent_title || ''}
                  onChange={(event) => setGoalDraft({ ...goalDraft, parent_title: event.target.value || null })}
                >
                  <option value="">Sin padre</option>
                  {proposalCandidates
                    .filter((candidate) => {
                      const candidateType = candidate.node_type || 'goal';
                      const childType = goalDraft.node_type || 'goal';
                      return candidate.title.trim().toLowerCase() !== goalDraft.title.trim().toLowerCase()
                        && canParentNode(candidateType, childType);
                    })
                    .map((candidate) => (
                      <option key={`${candidate.node_type}-${candidate.title}`} value={candidate.title}>
                        {NODE_TYPE_ICONS[candidate.node_type || 'goal']} {candidate.title}
                      </option>
                    ))}
                </select>
              </label>

              <label className="is-wide">
                <span>Título</span>
                <input
                  value={goalDraft.title}
                  onChange={(event) => setGoalDraft({ ...goalDraft, title: event.target.value })}
                />
              </label>

              <label>
                <span>Área</span>
                <select
                  value={goalDraft.domain_code || ''}
                  onChange={(event) => setGoalDraft({ ...goalDraft, domain_code: event.target.value || undefined })}
                >
                  <option value="">Sin área principal</option>
                  {domains.map((domain) => (
                    <option key={domain.code} value={domain.code}>{domain.icon} {domain.name_es}</option>
                  ))}
                </select>
              </label>

              {nodeSupportsHorizon(goalDraft.node_type || 'goal') && (
                <label>
                  <span>Horizonte</span>
                  <select
                    value={goalDraft.horizon || ''}
                    onChange={(event) => setGoalDraft({ ...goalDraft, horizon: (event.target.value || null) as ExtractedGoal['horizon'] })}
                  >
                    {!nodeRequiresHorizon(goalDraft.node_type || 'goal') && <option value="">Sin horizonte</option>}
                    {Object.entries(HORIZON_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}

              <label className="is-wide">
                <span>Descripción</span>
                <textarea
                  rows={3}
                  value={goalDraft.description || ''}
                  onChange={(event) => setGoalDraft({ ...goalDraft, description: event.target.value })}
                />
              </label>

              <label className="is-wide">
                <span>Por qué importa</span>
                <textarea
                  rows={3}
                  value={goalDraft.why_matters || ''}
                  onChange={(event) => setGoalDraft({ ...goalDraft, why_matters: event.target.value })}
                />
              </label>

              {nodeSupportsCadence(goalDraft.node_type || 'goal') && (
                <label className="is-wide">
                  <span>Cadencia</span>
                  <input
                    value={goalDraft.cadence_text || ''}
                    onChange={(event) => setGoalDraft({ ...goalDraft, cadence_text: event.target.value })}
                    placeholder="Ej. dos bloques por semana"
                  />
                </label>
              )}

              {nodeSupportsActionCosts(goalDraft.node_type || 'goal') && (
                <div className="nash-review-cost-fields is-wide">
                  {([
                    ['time_cost_min', 'Tiempo (min)'],
                    ['energy_cost', 'Energía (1-5)'],
                    ['attention_cost', 'Atención (1-5)'],
                  ] as const).map(([field, label]) => (
                    <label key={field}>
                      <span>{label}</span>
                      <input
                        type="number"
                        min={field === 'time_cost_min' ? 0 : 1}
                        max={field === 'time_cost_min' ? undefined : 5}
                        value={goalDraft[field] ?? ''}
                        onChange={(event) => setGoalDraft({
                          ...goalDraft,
                          [field]: event.target.value ? Number(event.target.value) : undefined,
                        })}
                      />
                    </label>
                  ))}
                </div>
              )}

              <label className="is-wide">
                <span>Lectura de Nash</span>
                <textarea
                  rows={3}
                  value={goalDraft.nash_opinion || ''}
                  onChange={(event) => setGoalDraft({ ...goalDraft, nash_opinion: event.target.value })}
                />
              </label>
            </div>

            {reviewError && <p className="nash-review-editor-error">{reviewError}</p>}
            <footer>
              <button type="button" className="is-discard" onClick={handleDiscardGoal} disabled={savingDraft}>
                Descartar propuesta
              </button>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoalKey(null);
                    setGoalDraft(null);
                    setReviewError(null);
                  }}
                  disabled={savingDraft}
                >
                  Cancelar
                </button>
                <button type="button" className="is-save" onClick={handleSaveGoalDraft} disabled={savingDraft}>
                  {savingDraft ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}

      {relationDraft && (
        <div className="nash-review-editor-backdrop" role="presentation">
          <section className="nash-review-editor is-relation" role="dialog" aria-modal="true" aria-labelledby="relation-editor-title">
            <header>
              <div>
                <span className="nash-kicker">Relación propuesta / todavía no aprobada</span>
                <h3 id="relation-editor-title">Editar tensión</h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar editor"
                onClick={() => {
                  setEditingRelationIndex(null);
                  setRelationDraft(null);
                  setReviewError(null);
                }}
              >
                ×
              </button>
            </header>

            <div className="nash-review-editor-fields">
              <label>
                <span>Origen</span>
                <select
                  value={relationDraft.source_title}
                  onChange={(event) => setRelationDraft({ ...relationDraft, source_title: event.target.value })}
                >
                  {proposalCandidates.map((goal) => (
                    <option key={`source-${goal.node_type}-${goal.title}`} value={goal.title}>{goal.title}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Destino</span>
                <select
                  value={relationDraft.target_title}
                  onChange={(event) => setRelationDraft({ ...relationDraft, target_title: event.target.value })}
                >
                  {proposalCandidates.map((goal) => (
                    <option key={`target-${goal.node_type}-${goal.title}`} value={goal.title}>{goal.title}</option>
                  ))}
                </select>
              </label>
              <label className="is-wide">
                <span>Tipo de relación</span>
                <select
                  value={relationDraft.relation_type}
                  onChange={(event) => setRelationDraft({
                    ...relationDraft,
                    relation_type: event.target.value as ExtractedGoalRelation['relation_type'],
                  })}
                >
                  {RELATION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="is-wide">
                <span>Qué significa en tu vida</span>
                <textarea
                  rows={5}
                  value={relationDraft.note || ''}
                  onChange={(event) => setRelationDraft({ ...relationDraft, note: event.target.value })}
                />
              </label>
              <p className="nash-review-relation-note is-wide">
                La relación se añadirá al mapa cuando ambos nodos estén aprobados. Guardarla aquí solo corrige el borrador.
              </p>
            </div>

            {reviewError && <p className="nash-review-editor-error">{reviewError}</p>}
            <footer>
              <button type="button" className="is-discard" onClick={handleDiscardRelation} disabled={savingDraft}>
                Descartar relación
              </button>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRelationIndex(null);
                    setRelationDraft(null);
                    setReviewError(null);
                  }}
                  disabled={savingDraft}
                >
                  Cancelar
                </button>
                <button type="button" className="is-save" onClick={handleSaveRelationDraft} disabled={savingDraft}>
                  {savingDraft ? 'Guardando...' : 'Guardar relación'}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}

function canParentNode(parentType: GoalNodeType, childType: GoalNodeType): boolean {
  if (parentType === 'identity') return childType === 'goal' || childType === 'system';
  if (parentType === 'goal') return childType === 'goal' || childType === 'system' || childType === 'action';
  if (parentType === 'system') return childType === 'action';
  return false;
}

function getGoalTypeBadge(goal: Goal): string {
  if (goal.node_type === 'goal') {
    if (goal.parent_goal_id) return 'Sub-goal';
    return 'Goal';
  }
  return NODE_TYPE_LABELS[goal.node_type];
}

function formatWheelDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('es-PE', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

function LifeWheelHistoryView({
  domains,
  snapshots,
}: {
  domains: LifeDomain[];
  snapshots: LifeWheelSnapshot[];
}) {
  if (!snapshots.length) return null;
  const width = Math.max(720, snapshots.length * 92);
  const height = 240;
  const padding = { top: 40, right: 74, bottom: 42, left: 74 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const pointFor = (snapshot: LifeWheelSnapshot, index: number) => ({
    x: padding.left + (snapshots.length === 1 ? chartWidth / 2 : (index / (snapshots.length - 1)) * chartWidth),
    y: padding.top + ((10 - snapshot.average) / 9) * chartHeight,
  });
  const points = snapshots.map(pointFor);
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const latest = snapshots.at(-1);
  const previous = snapshots.at(-2);
  const averageDelta = latest && previous ? latest.average - previous.average : null;
  const columnWidth = 132;

  return (
    <section className="mt-6 overflow-hidden rounded-3xl border border-[var(--nash-border)] bg-[var(--nash-bg)]">
      <div className="grid gap-5 border-b border-[var(--nash-border)] p-5 md:grid-cols-[minmax(0,1.25fr)_minmax(190px,0.75fr)] md:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="nash-kicker">Evolucion</p>
              <h4 className="mt-2 text-lg font-medium">Tu equilibrio a traves del tiempo</h4>
            </div>
            <span className="rounded-full bg-[var(--nash-lilac-soft)] px-3 py-1 text-lg text-[var(--nash-wine)]">
              {snapshots.length} {snapshots.length === 1 ? 'foto' : 'fotos'}
            </span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Promedio de la rueda de vida a través del tiempo">
              {[1,5,10].map(value => { const y=padding.top+((10-value)/9)*chartHeight; return <g key={value}><line x1={padding.left} x2={width-padding.right} y1={y} y2={y} stroke="var(--nash-border)" /><text x={padding.left-16} y={y+6} textAnchor="end" fontSize="18" fill="currentColor">{value}</text></g>; })}
              <path d={path} fill="none" stroke="var(--nash-accent)" strokeWidth={3} />
              {points.map((point,index) => <g key={snapshots[index].id}><circle cx={point.x} cy={point.y} r={5} fill="var(--nash-accent)" /><text x={point.x} y={point.y-12} textAnchor="middle" fontSize="18" fill="currentColor">{snapshots[index].average.toFixed(1)}</text><text x={point.x} y={height-12} textAnchor="middle" fontSize="18" fill="currentColor">{formatWheelDate(snapshots[index].snapshot_date)}</text></g>)}
            </svg>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl bg-[var(--nash-surface)] p-5">
          <div>
            <p className="text-lg uppercase tracking-[0.12em] text-[var(--nash-text-muted)]">Ultima foto</p>
            <p className="mt-2 text-4xl font-light tracking-[-0.06em]">{latest?.average.toFixed(1)}</p>
            <p className="mt-1 text-lg text-[var(--nash-text-muted)]">{latest && formatWheelDate(latest.snapshot_date)}</p>
          </div>
          <p className="mt-8 text-lg leading-relaxed text-[var(--nash-text-muted)]">
            {averageDelta === null
              ? 'Este es tu punto de partida. La proxima foto mostrara la direccion del cambio.'
              : averageDelta === 0
                ? 'El promedio se mantuvo. Mira el mapa para ver cambios que se compensaron entre areas.'
                : `${averageDelta > 0 ? '+' : ''}${averageDelta.toFixed(1)} puntos frente a la foto anterior.`}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto p-5 md:p-6">
        <div
          className="grid items-center gap-2"
          style={{ gridTemplateColumns: `minmax(240px, 1fr) repeat(${snapshots.length}, ${columnWidth}px)`, minWidth: 240 + snapshots.length * (columnWidth + 8) }}
        >
          <span className="text-lg uppercase tracking-[0.1em] text-[var(--nash-text-muted)]">Area</span>
          {snapshots.map((snapshot) => (
            <span key={snapshot.id} className="text-center text-lg text-[var(--nash-text-muted)]">{formatWheelDate(snapshot.snapshot_date)}</span>
          ))}
          {domains.map((domain) => (
            <div key={domain.code} className="contents">
              <span className="truncate text-lg" title={domain.name_es}>{domain.icon} {domain.name_es}</span>
              {snapshots.map((snapshot) => {
                const rating = snapshot.ratings[domain.code];
                return (
                  <span
                    key={`${snapshot.id}-${domain.code}`}
                    className="grid h-9 place-items-center rounded-xl border border-white/70 text-lg font-semibold"
                    style={{
                      background: rating ? `color-mix(in srgb, ${domain.color} ${20 + rating * 7}%, white)` : 'var(--nash-surface-2)',
                    }}
                    title={`${domain.name_es}: ${rating || 'sin dato'}`}
                  >
                    {rating || '–'}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Metas() {
  const [domains, setDomains] = useState<LifeDomain[]>([]);
  const [wheelHistory, setWheelHistory] = useState<LifeWheelSnapshot[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [summary, setSummary] = useState<GoalsSummary | null>(null);
  const [graphNodes, setGraphNodes] = useState<Goal[]>([]);
  const [graphEdges, setGraphEdges] = useState<GoalGraphEdge[]>([]);
  const [reviewSession, setReviewSession] = useState<DiscoverySession | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [horizonFilter, setHorizonFilter] = useState<string>('');
  const [domainFilter, setDomainFilter] = useState<string>('');
  const [nodeTypeFilter, setNodeTypeFilter] = useState<string>('');

  // UI state
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [discoverySessionId, setDiscoverySessionId] = useState<number | null>(null);
  const [workspaceView, setWorkspaceView] = useState<GoalsWorkspaceView>('map');
  const [ratingValues, setRatingValues] = useState<Record<string, number>>({});
  const [savingRatings, setSavingRatings] = useState(false);

  // New goal form
  const [newGoal, setNewGoal] = useState({
    node_type: 'goal' as GoalNodeType,
    title: '',
    domain_code: '',
    description: '',
    why_matters: '',
    horizon: 'quarterly',
    start_date: '',
    target_date: '',
    cadence_text: '',
    time_cost_min: '',
    energy_cost: '',
    attention_cost: '',
    motivation_type: '',
  });
  const [savingGoal, setSavingGoal] = useState(false);
  const [selectedGraphGoalId, setSelectedGraphGoalId] = useState<number | null>(null);
  const [selectedGraphEdgeId, setSelectedGraphEdgeId] = useState<string | null>(null);
  const [relationFilter, setRelationFilter] = useState<GraphRelationFilter>('all');
  const [focusGraphSelection, setFocusGraphSelection] = useState(true);
  const [editingGraphGoal, setEditingGraphGoal] = useState(false);
  const [goalEditDraft, setGoalEditDraft] = useState<GoalEditDraft | null>(null);
  const [savingGraphGoal, setSavingGraphGoal] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [relationTargetId, setRelationTargetId] = useState<string>('');
  const [relationType, setRelationType] = useState<(typeof RELATION_OPTIONS)[number]['value']>('requires');
  const [relationNote, setRelationNote] = useState('');
  const [savingRelation, setSavingRelation] = useState(false);
  const [updatingParent, setUpdatingParent] = useState(false);

  const loadData = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const [domainsRes, historyRes, goalsRes, summaryRes, graphRes, reviewRes] = await Promise.all([
        fetchLifeDomains(),
        fetchLifeWheelHistory(),
        fetchGoals({
          status: statusFilter || undefined,
          domain: domainFilter || undefined,
          horizon: horizonFilter || undefined,
          node_type: (nodeTypeFilter || undefined) as GoalNodeType | undefined,
        }),
        fetchGoalsSummary(),
        fetchGoalsGraph('all'),
        fetchLatestGoalReview(),
      ]);
      setDomains(domainsRes.domains);
      setWheelHistory(historyRes.snapshots || []);
      setGoals(goalsRes.goals);
      setSummary(summaryRes);
      setGraphNodes(graphRes.nodes || []);
      setGraphEdges(graphRes.edges || []);
      setReviewSession(reviewRes.session || null);

      // Initialize rating values from current ratings
      const currentRatings: Record<string, number> = {};
      domainsRes.domains.forEach((d) => {
        if (d.latest_rating) {
          currentRatings[d.code] = d.latest_rating;
        }
      });
      setRatingValues(currentRatings);
    } catch (e) {
      console.error('Error loading goals data:', e);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [statusFilter, horizonFilter, domainFilter, nodeTypeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRatingChange = (code: string, value: number) => {
    setRatingValues((prev) => ({ ...prev, [code]: value }));
  };

  const openNewDiscovery = () => {
    setDiscoverySessionId(null);
    setShowDiscovery(true);
  };

  const closeDiscovery = () => {
    setShowDiscovery(false);
    setDiscoverySessionId(null);
    void loadData();
  };

  const handleSaveRatings = async () => {
    setSavingRatings(true);
    try {
      await rateDomains(ratingValues);
      setShowRatingModal(false);
      loadData();
    } catch (e) {
      console.error('Error saving ratings:', e);
    } finally {
      setSavingRatings(false);
    }
  };

  const handleCreateGoal = async () => {
    if (!newGoal.title.trim()) return;

    setSavingGoal(true);
    try {
      const nodeType = newGoal.node_type;
      const result = await createGoal({
        ...newGoal,
        node_type: nodeType,
        domain_code: newGoal.domain_code || undefined,
        horizon: nodeSupportsHorizon(nodeType) ? (newGoal.horizon as Goal['horizon']) : null,
        motivation_type: newGoal.motivation_type || undefined,
        start_date: newGoal.start_date || undefined,
        target_date: newGoal.target_date || undefined,
        cadence_text: nodeSupportsCadence(nodeType) ? (newGoal.cadence_text || undefined) : undefined,
        time_cost_min: nodeSupportsActionCosts(nodeType) && newGoal.time_cost_min ? Number(newGoal.time_cost_min) : undefined,
        energy_cost: nodeSupportsActionCosts(nodeType) && newGoal.energy_cost ? Number(newGoal.energy_cost) : undefined,
        attention_cost: nodeSupportsActionCosts(nodeType) && newGoal.attention_cost ? Number(newGoal.attention_cost) : undefined,
      });
      if (result.ok) {
        setShowGoalModal(false);
        setNewGoal({
          node_type: 'goal',
          title: '',
          domain_code: '',
          description: '',
          why_matters: '',
          horizon: 'quarterly',
          start_date: '',
          target_date: '',
          cadence_text: '',
          time_cost_min: '',
          energy_cost: '',
          attention_cost: '',
          motivation_type: '',
        });
        loadData();
      }
    } catch (e) {
      console.error('Error creating goal:', e);
    } finally {
      setSavingGoal(false);
    }
  };

  const handleUpdateGoalStatus = async (goalId: number, status: string) => {
    try {
      await updateGoal(goalId, { status: status as Goal['status'] });
      loadData();
    } catch (e) {
      console.error('Error updating goal:', e);
    }
  };

  const handleUpdateProgress = async (goalId: number, progress: number) => {
    try {
      await updateGoal(goalId, { progress_pct: progress });
      loadData();
    } catch (e) {
      console.error('Error updating progress:', e);
    }
  };

  const handleDeleteGoal = async (goalId: number): Promise<boolean> => {
    if (!confirm('¿Eliminar esta meta?')) return false;
    try {
      await deleteGoal(goalId);
      loadData();
      return true;
    } catch (e) {
      console.error('Error deleting goal:', e);
      return false;
    }
    return false;
  };

  // Calculate average rating for wheel visualization
  const avgRating = domains.length > 0
    ? domains.reduce((sum, d) => sum + (d.latest_rating || 0), 0) / domains.filter(d => d.latest_rating).length || 0
    : 0;

  const visibleGraphNodes = useMemo(() => {
    if (goals.length === 0) return [];
    const graphById = new Map(graphNodes.map((node) => [node.id, node]));
    return goals.map((goal) => graphById.get(goal.id) || goal);
  }, [goals, graphNodes]);

  const visibleGraphEdges = useMemo(() => {
    const visibleIds = new Set(visibleGraphNodes.map((goal) => goal.id));
    return graphEdges.filter((edge) => {
      if (!visibleIds.has(edge.source_goal_id) || !visibleIds.has(edge.target_goal_id)) return false;
      if (relationFilter === 'all') return true;
      if (relationFilter === 'hierarchy') return edge.kind === 'parent';
      return getEdgeCategory(edge) === relationFilter;
    });
  }, [graphEdges, relationFilter, visibleGraphNodes]);

  const graphFocusIds = useMemo(() => {
    if (!focusGraphSelection || selectedGraphGoalId == null) return null;
    const ids = new Set<number>([selectedGraphGoalId]);
    visibleGraphEdges.forEach((edge) => {
      if (edge.source_goal_id === selectedGraphGoalId) ids.add(edge.target_goal_id);
      if (edge.target_goal_id === selectedGraphGoalId) ids.add(edge.source_goal_id);
    });
    return ids;
  }, [focusGraphSelection, selectedGraphGoalId, visibleGraphEdges]);

  const goalsGraphLayout = useMemo(() => {
    const cardWidth = 350;
    const horizontalGap = 42;
    const verticalGap = 64;
    const paddingX = 46;
    const paddingTop = 58;
    const paddingBottom = 54;
    const minWidth = 1080;
    const minHeight = 360;

    if (visibleGraphNodes.length === 0) {
      return {
        width: minWidth,
        height: minHeight,
        depthById: {} as Record<number, number>,
        childrenCountById: {} as Record<number, number>,
        positionsById: {} as Record<number, GoalGraphNodePosition>,
      };
    }

    const parentEdges = visibleGraphEdges.filter((edge) => edge.kind === 'parent');
    const parentByChild = new Map<number, number[]>();
    const childrenCountById: Record<number, number> = {};

    for (const goal of visibleGraphNodes) {
      childrenCountById[goal.id] = 0;
    }

    for (const edge of parentEdges) {
      const list = parentByChild.get(edge.target_goal_id) || [];
      list.push(edge.source_goal_id);
      parentByChild.set(edge.target_goal_id, list);
      childrenCountById[edge.source_goal_id] = (childrenCountById[edge.source_goal_id] || 0) + 1;
    }

    const depthMemo = new Map<number, number>();
    const visiting = new Set<number>();

    const computeDepth = (goalId: number): number => {
      if (depthMemo.has(goalId)) return depthMemo.get(goalId)!;
      if (visiting.has(goalId)) return 0;

      visiting.add(goalId);
      const parents = parentByChild.get(goalId) || [];
      let depth = 0;
      if (parents.length > 0) {
        const parentDepths = parents.map((parentId) => computeDepth(parentId));
        depth = Math.min(...parentDepths) + 1;
      }
      visiting.delete(goalId);
      depthMemo.set(goalId, depth);
      return depth;
    };

    const depthById: Record<number, number> = {};
    let maxDepth = 0;
    for (const goal of visibleGraphNodes) {
      const depth = computeDepth(goal.id);
      depthById[goal.id] = depth;
      maxDepth = Math.max(maxDepth, depth);
    }

    const levels = new Map<number, Goal[]>();
    for (const goal of visibleGraphNodes) {
      const depth = depthById[goal.id] || 0;
      const levelGoals = levels.get(depth) || [];
      levelGoals.push(goal);
      levels.set(depth, levelGoals);
    }

    const sortedLevels = [...levels.entries()].sort(([left], [right]) => left - right);
    const maxColumns = Math.max(1, ...sortedLevels.map(([, levelGoals]) => levelGoals.length));
    const width = Math.max(minWidth, paddingX * 2 + maxColumns * cardWidth + (maxColumns - 1) * horizontalGap);
    const positionsById: Record<number, GoalGraphNodePosition> = {};
    let nextY = paddingTop;

    for (const [, levelGoalsRaw] of sortedLevels) {
      const levelGoals = [...levelGoalsRaw].sort((a, b) => {
        const childDiff = (childrenCountById[b.id] || 0) - (childrenCountById[a.id] || 0);
        if (childDiff !== 0) return childDiff;
        return a.title.localeCompare(b.title);
      });

      const nodeDrafts = levelGoals.map((goal) => {
        const titleLines = wrapGraphTitle(goal.title);
        const height = Math.max(96, 60 + titleLines.length * 24);
        return { goal, titleLines, height };
      });
      const rowHeight = Math.max(...nodeDrafts.map((draft) => draft.height));
      const totalRowWidth = nodeDrafts.length * cardWidth + (nodeDrafts.length - 1) * horizontalGap;
      const startX = Math.max(paddingX, (width - totalRowWidth) / 2);

      nodeDrafts.forEach((draft, idx) => {
        positionsById[draft.goal.id] = {
          x: startX + idx * (cardWidth + horizontalGap) + cardWidth / 2,
          y: nextY + rowHeight / 2,
          width: cardWidth,
          height: draft.height,
          titleLines: draft.titleLines,
        };
      });
      nextY += rowHeight + verticalGap;
    }
    const height = Math.max(minHeight, nextY + paddingBottom - verticalGap);

    return {
      width,
      height,
      depthById,
      childrenCountById,
      positionsById,
    };
  }, [visibleGraphEdges, visibleGraphNodes]);

  const graphGoalById = useMemo(() => {
    const map = new Map<number, Goal>();
    for (const goal of graphNodes) {
      map.set(goal.id, goal);
    }
    return map;
  }, [graphNodes]);

  const selectedGraphGoal = useMemo(() => {
    if (selectedGraphGoalId == null) return null;
    return graphGoalById.get(selectedGraphGoalId) || null;
  }, [graphGoalById, selectedGraphGoalId]);

  const selectedGraphRelations = useMemo(() => {
    if (!selectedGraphGoal) return [];
    return graphEdges.filter(
      (edge) => edge.source_goal_id === selectedGraphGoal.id || edge.target_goal_id === selectedGraphGoal.id,
    );
  }, [graphEdges, selectedGraphGoal]);

  const selectedGraphEdge = useMemo(() => {
    if (!selectedGraphEdgeId) return null;
    return visibleGraphEdges.find((edge) => edge.id === selectedGraphEdgeId) || null;
  }, [selectedGraphEdgeId, visibleGraphEdges]);

  useEffect(() => {
    if (visibleGraphNodes.length === 0) {
      setSelectedGraphGoalId(null);
      return;
    }
    if (selectedGraphGoalId == null || !visibleGraphNodes.some((goal) => goal.id === selectedGraphGoalId)) {
      setSelectedGraphGoalId(visibleGraphNodes[0].id);
    }
  }, [selectedGraphGoalId, visibleGraphNodes]);

  useEffect(() => {
    if (!selectedGraphEdgeId) return;
    if (!visibleGraphEdges.some((edge) => edge.id === selectedGraphEdgeId)) {
      setSelectedGraphEdgeId(null);
    }
  }, [selectedGraphEdgeId, visibleGraphEdges]);

  useEffect(() => {
    if (!selectedGraphGoal) {
      setGoalEditDraft(null);
      setEditingGraphGoal(false);
      setRelationTargetId('');
      return;
    }

    const tags = selectedGraphGoal.domain_tags || [];
    const conflictsText =
      typeof selectedGraphGoal.conflicts_json === 'string'
        ? selectedGraphGoal.conflicts_json
        : JSON.stringify(selectedGraphGoal.conflicts_json ?? [], null, 2);
    const synergiesText =
      typeof selectedGraphGoal.synergies_json === 'string'
        ? selectedGraphGoal.synergies_json
        : JSON.stringify(selectedGraphGoal.synergies_json ?? [], null, 2);

    setGoalEditDraft({
      node_type: selectedGraphGoal.node_type || 'goal',
      title: selectedGraphGoal.title || '',
      description: selectedGraphGoal.description || '',
      why_matters: selectedGraphGoal.why_matters || '',
      domain_code: selectedGraphGoal.domain_code || '',
      domain_tags_input: tags.join(' | '),
      horizon: selectedGraphGoal.horizon || 'quarterly',
      start_date: selectedGraphGoal.start_date || '',
      target_date: selectedGraphGoal.target_date || '',
      cadence_text: selectedGraphGoal.cadence_text || '',
      time_cost_min: selectedGraphGoal.time_cost_min != null ? String(selectedGraphGoal.time_cost_min) : '',
      energy_cost: selectedGraphGoal.energy_cost != null ? String(selectedGraphGoal.energy_cost) : '',
      attention_cost: selectedGraphGoal.attention_cost != null ? String(selectedGraphGoal.attention_cost) : '',
      status: selectedGraphGoal.status || 'active',
      progress_pct: selectedGraphGoal.progress_pct ?? 0,
      motivation_type: selectedGraphGoal.motivation_type || '',
      importance: selectedGraphGoal.importance != null ? String(selectedGraphGoal.importance) : '',
      difficulty: selectedGraphGoal.difficulty != null ? String(selectedGraphGoal.difficulty) : '',
      commitment: selectedGraphGoal.commitment != null ? String(selectedGraphGoal.commitment) : '',
      specificity: selectedGraphGoal.specificity != null ? String(selectedGraphGoal.specificity) : '',
      locus_of_control: selectedGraphGoal.locus_of_control || '',
      nash_opinion: selectedGraphGoal.nash_opinion || '',
      coherence_score: selectedGraphGoal.coherence_score != null ? String(selectedGraphGoal.coherence_score) : '',
      conflicts_json: conflictsText || '[]',
      synergies_json: synergiesText || '[]',
      priority_rank: selectedGraphGoal.priority_rank != null ? String(selectedGraphGoal.priority_rank) : '',
    });

    const firstCandidate = graphNodes.find(
      (goal) => goal.id !== selectedGraphGoal.id && canParentNode(goal.node_type, selectedGraphGoal.node_type),
    );
    setRelationTargetId(firstCandidate ? String(firstCandidate.id) : '');
    setEditingGraphGoal(false);
  }, [graphNodes, selectedGraphGoal]);

  const handleSaveGraphGoalEdits = async () => {
    if (!selectedGraphGoal || !goalEditDraft) return;

    const toInt = (raw: string) => {
      if (!raw.trim()) return null;
      const value = Number(raw);
      return Number.isFinite(value) ? Math.round(value) : null;
    };
    const toFloat = (raw: string) => {
      if (!raw.trim()) return null;
      const value = Number(raw);
      return Number.isFinite(value) ? value : null;
    };
    const parseJsonField = (raw: string) => {
      const text = raw.trim();
      if (!text) return '[]';
      try {
        return JSON.stringify(JSON.parse(text));
      } catch {
        return JSON.stringify(text.split('\n').map((line) => line.trim()).filter(Boolean));
      }
    };

    const updates = {
      node_type: goalEditDraft.node_type,
      title: goalEditDraft.title.trim(),
      description: goalEditDraft.description.trim() || null,
      why_matters: goalEditDraft.why_matters.trim() || null,
      domain_code: goalEditDraft.domain_code || null,
      domain_tags: parseDomainTagsInput(goalEditDraft.domain_tags_input),
      horizon: nodeSupportsHorizon(goalEditDraft.node_type) ? (goalEditDraft.horizon as Goal['horizon']) : null,
      start_date: goalEditDraft.start_date || null,
      target_date: goalEditDraft.target_date || null,
      cadence_text: nodeSupportsCadence(goalEditDraft.node_type) ? (goalEditDraft.cadence_text.trim() || null) : null,
      time_cost_min: nodeSupportsActionCosts(goalEditDraft.node_type) ? toInt(goalEditDraft.time_cost_min) : null,
      energy_cost: nodeSupportsActionCosts(goalEditDraft.node_type) ? toInt(goalEditDraft.energy_cost) : null,
      attention_cost: nodeSupportsActionCosts(goalEditDraft.node_type) ? toInt(goalEditDraft.attention_cost) : null,
      status: goalEditDraft.status,
      progress_pct: Math.max(0, Math.min(100, goalEditDraft.progress_pct)),
      motivation_type: (goalEditDraft.motivation_type || null) as Goal['motivation_type'],
      importance: toInt(goalEditDraft.importance),
      difficulty: toInt(goalEditDraft.difficulty),
      commitment: toInt(goalEditDraft.commitment),
      specificity: toInt(goalEditDraft.specificity),
      locus_of_control: (goalEditDraft.locus_of_control || null) as Goal['locus_of_control'],
      nash_opinion: goalEditDraft.nash_opinion.trim() || null,
      coherence_score: toFloat(goalEditDraft.coherence_score),
      conflicts_json: parseJsonField(goalEditDraft.conflicts_json),
      synergies_json: parseJsonField(goalEditDraft.synergies_json),
      priority_rank: toInt(goalEditDraft.priority_rank),
    };

    if (!updates.title) {
      setGraphError('La meta necesita título.');
      return;
    }

    setSavingGraphGoal(true);
    setGraphError(null);
    try {
      const result = await updateGoal(selectedGraphGoal.id, updates);
      if (!result.ok) {
        setGraphError(result.error || 'No se pudo actualizar la meta.');
      } else {
        await loadData();
        setSelectedGraphGoalId(selectedGraphGoal.id);
        setEditingGraphGoal(false);
      }
    } catch {
      setGraphError('Error guardando cambios del nodo.');
    } finally {
      setSavingGraphGoal(false);
    }
  };

  const handleUpdateGraphParent = async (newParentIdRaw: string) => {
    if (!selectedGraphGoal) return;
    const parentGoalId = newParentIdRaw ? Number(newParentIdRaw) : null;

    setUpdatingParent(true);
    setGraphError(null);
    try {
      const result = await updateGoal(selectedGraphGoal.id, { parent_goal_id: parentGoalId });
      if (!result.ok) {
        setGraphError(result.error || 'No se pudo actualizar nodo padre.');
      } else {
        await loadData();
        setSelectedGraphGoalId(selectedGraphGoal.id);
      }
    } catch {
      setGraphError('Error actualizando jerarquía.');
    } finally {
      setUpdatingParent(false);
    }
  };

  const handleCreateGraphRelation = async () => {
    if (!selectedGraphGoal || !relationTargetId) return;

    setSavingRelation(true);
    setGraphError(null);
    try {
      const result = await createGoalRelation({
        source_goal_id: selectedGraphGoal.id,
        target_goal_id: Number(relationTargetId),
        relation_type: relationType,
        note: relationNote.trim() || undefined,
      });
      if (!result.ok) {
        setGraphError(result.error || 'No se pudo crear la relación.');
      } else {
        setRelationNote('');
        await loadData();
        setSelectedGraphGoalId(selectedGraphGoal.id);
      }
    } catch {
      setGraphError('Error creando relación.');
    } finally {
      setSavingRelation(false);
    }
  };

  const handleDeleteGraphRelation = async (relationId: number) => {
    setGraphError(null);
    try {
      const result = await deleteGoalRelation(relationId);
      if (!result.ok) {
        setGraphError(result.error || 'No se pudo eliminar la relación.');
      } else {
        await loadData();
      }
    } catch {
      setGraphError('Error eliminando relación.');
    }
  };

  const handleDeleteSelectedGraphGoal = async () => {
    if (!selectedGraphGoal) return;
    const deleted = await handleDeleteGoal(selectedGraphGoal.id);
    if (deleted) {
      setSelectedGraphGoalId(null);
      setGraphError(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <p className="text-[var(--nash-text-muted)]">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="nash-goals-page">
      <header className="nash-goals-toolbar">
        <div className="nash-goals-toolbar-actions">
          <h1>Metas</h1>
          <div className="nash-goals-actions">
          <button
            onClick={openNewDiscovery}
            className="nash-goals-talk"
          >

            <span>Explorar metas</span>
          </button>
          <button
            onClick={() => setShowGoalModal(true)}
            className="nash-soft-pill"
          >
            + Meta
          </button>
        </div>
        </div>

        {summary && (
          <div className="nash-goals-summary-strip" aria-label="Resumen de metas">
            <span><strong>{summary.active}</strong> activas</span>

            <span><strong>{summary.completed}</strong> logradas</span>

          </div>
        )}
      </header>

      <label className="workspace-selector">Metas<select value={workspaceView} onChange={e => setWorkspaceView(e.target.value as GoalsWorkspaceView)}><option value="map">Mapa</option><option value="review">Revisión</option><option value="wheel">Rueda de la vida</option><option value="list">Lista</option></select></label>

      <main className="nash-goals-workspace">

      {workspaceView === 'review' && (
        <GoalReviewWorkspace
          session={reviewSession}
          savedGoals={graphNodes}
          domains={domains}
          onChanged={() => loadData(false)}
          onStart={openNewDiscovery}
        />
      )}

      {/* Wheel of Life Section */}
      {workspaceView === 'wheel' && (
      <div className="nash-goals-panel nash-wheel-panel bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-semibold text-[var(--nash-text)]">Rueda de la Vida</h3>
            <p className="text-lg text-[var(--nash-text-muted)]">
              Promedio: {avgRating.toFixed(1)}/10
            </p>
          </div>
          <button
            onClick={() => setShowRatingModal(true)}
            className="text-lg text-[var(--nash-accent)] hover:underline cursor-pointer"
          >
            Actualizar
          </button>
        </div>

        {/* Domain Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {domains.map((domain) => (
            <div
              key={domain.code}
              className="bg-[var(--nash-bg)] rounded-lg p-3 text-center"
              style={{ borderLeft: `4px solid ${domain.color}` }}
            >
              <span className="text-2xl">{domain.icon}</span>
              <p className="text-lg font-medium mt-1">{domain.name_es}</p>
              <p className="text-xl font-bold" style={{ color: domain.color }}>
                {domain.latest_rating || '-'}
              </p>
            </div>
          ))}
        </div>

        <LifeWheelHistoryView domains={domains} snapshots={wheelHistory} />
      </div>
      )}

      {/* Filters */}
      {(workspaceView === 'map' || workspaceView === 'list') && <details className="instrument-details"><summary>Filtrar metas</summary><div className="nash-goals-filters flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
        >
          <option value="">Todos los estados</option>
          <option value="active">Activas</option>
          <option value="completed">Completadas</option>
          <option value="paused">Pausadas</option>
          <option value="abandoned">Abandonadas</option>
        </select>

        <select
          value={horizonFilter}
          onChange={(e) => setHorizonFilter(e.target.value)}
          className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
        >
          <option value="">Todos los horizontes</option>
          {Object.entries(HORIZON_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>

        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
        >
          <option value="">Todos los dominios</option>
          {domains.map((d) => (
            <option key={d.code} value={d.code}>{d.icon} {d.name_es}</option>
          ))}
        </select>

        <select
          value={nodeTypeFilter}
          onChange={(e) => setNodeTypeFilter(e.target.value)}
          className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
        >
          <option value="">Todos los tipos</option>
          {Object.entries(NODE_TYPE_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{NODE_TYPE_ICONS[key as GoalNodeType]} {label}</option>
          ))}
        </select>
      </div></details>}

      {/* Goals Graph Visualizer */}
      {workspaceView === 'map' && (
      <div className="nash-goals-panel nash-goals-graph-panel bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg p-4">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="font-semibold text-[var(--nash-text)]">Mapa de metas</h3>
            <p className="text-lg text-[var(--nash-text-muted)]">
              Elige una meta para ver sus conexiones.
            </p>
            <details className="map-options"><summary>Relaciones y leyenda</summary>
              <label>Relaciones<select value={relationFilter} onChange={e => setRelationFilter(e.target.value as GraphRelationFilter)}>{GRAPH_RELATION_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
              <label><input type="checkbox" checked={focusGraphSelection} onChange={e => setFocusGraphSelection(e.target.checked)} />Enfocar la meta seleccionada</label>
              <div className="flex flex-wrap gap-2">{Object.entries(NODE_TYPE_LABELS).map(([key,label]) => <span key={key}>{NODE_TYPE_ICONS[key as GoalNodeType]} {label}</span>)}</div>
            </details>
          </div>
          <span className="text-lg text-[var(--nash-text-muted)]">
            {visibleGraphNodes.length} nodos · {visibleGraphEdges.length} enlaces
          </span>
        </div>

        {graphError && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-lg text-red-700">
            {graphError}
          </div>
        )}

        {visibleGraphNodes.length === 0 ? (
          <p className="text-lg text-[var(--nash-text-muted)] py-6 text-center">
            No hay metas para visualizar con los filtros actuales.
          </p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)] gap-4">
            <div className="nash-map-canvas overflow-x-auto border border-[var(--nash-border)] rounded-lg bg-[var(--nash-bg)] p-2">
              <svg
                width={goalsGraphLayout.width}
                height={goalsGraphLayout.height}
                viewBox={`0 0 ${goalsGraphLayout.width} ${goalsGraphLayout.height}`}
              >
                <defs>
                  <marker id="goal-arrow-dependence" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill={EDGE_CATEGORY_COLORS.dependence} />
                  </marker>
                  <marker id="goal-arrow-affinity" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill={EDGE_CATEGORY_COLORS.affinity} />
                  </marker>
                  <marker id="goal-arrow-conflict" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0,0 L8,4 L0,8 Z" fill={EDGE_CATEGORY_COLORS.conflict} />
                  </marker>
                </defs>
                {visibleGraphEdges.map((edge) => {
                  const source = goalsGraphLayout.positionsById[edge.source_goal_id];
                  const target = goalsGraphLayout.positionsById[edge.target_goal_id];
                  if (!source || !target) return null;

                  const category = getEdgeCategory(edge);
                  const color = EDGE_CATEGORY_COLORS[category];
                  const selected = selectedGraphEdgeId === edge.id;
                  const edgeInFocus = !graphFocusIds || graphFocusIds.has(edge.source_goal_id) || graphFocusIds.has(edge.target_goal_id);
                  const startX = source.x;
                  const startY = source.y + source.height / 2;
                  const endX = target.x;
                  const endY = target.y - target.height / 2;
                  const sameRow = Math.abs(source.y - target.y) < 28;
                  const controlYOffset = sameRow ? 58 : Math.max(52, Math.abs(endY - startY) * 0.42);
                  const path = sameRow
                    ? `M ${startX} ${source.y} C ${startX} ${source.y - controlYOffset}, ${endX} ${target.y - controlYOffset}, ${endX} ${target.y}`
                    : `M ${startX} ${startY} C ${startX} ${startY + controlYOffset}, ${endX} ${endY - controlYOffset}, ${endX} ${endY}`;
                  const relationLabel = RELATION_LABELS[edge.relation_type] || edge.relation_type;
                  const labelWidth = Math.max(144, relationLabel.length * 11 + 28);
                  const labelX = (startX + endX) / 2;
                  const labelY = sameRow ? Math.min(source.y, target.y) - controlYOffset + 4 : (startY + endY) / 2;

                  return (
                    <g
                      key={edge.id}
                      className="nash-map-edge"
                      style={{ opacity: selected ? 1 : edgeInFocus ? 0.88 : 0.13 }}
                      onClick={() => {
                        setSelectedGraphEdgeId(edge.id);
                        setSelectedGraphGoalId(edge.source_goal_id);
                        setGraphError(null);
                      }}
                    >
                      <path
                        d={path}
                        fill="none"
                        stroke={color}
                        strokeWidth={selected ? 3.2 : edge.kind === 'parent' ? 2.4 : 1.9}
                        strokeDasharray={edge.kind === 'parent' ? '0' : category === 'conflict' ? '4 5' : '6 5'}
                        markerEnd={`url(#goal-arrow-${category})`}
                      />
                      <rect
                        x={labelX - labelWidth / 2}
                        y={labelY - 17}
                        width={labelWidth}
                        height={34}
                        rx={9}
                        fill="rgba(255,254,250,0.88)"
                        stroke={color}
                        strokeOpacity={0.22}
                      />
                      <text
                        x={labelX}
                        y={labelY + 6}
                        textAnchor="middle"
                        fontSize="18"
                        fill={color}
                      >
                        {relationLabel}
                      </text>
                    </g>
                  );
                })}

                {visibleGraphNodes.map((goal) => {
                  const pos = goalsGraphLayout.positionsById[goal.id];
                  if (!pos) return null;

                  const childrenCount = goalsGraphLayout.childrenCountById[goal.id] || 0;
                  const color = getColorByChildCount(childrenCount);
                  const selected = selectedGraphGoalId === goal.id;
                  const typeIcon = NODE_TYPE_ICONS[goal.node_type];
                  const typeLabel = getGoalTypeBadge(goal);
                  const nodeInFocus = !graphFocusIds || graphFocusIds.has(goal.id);

                  return (
                    <g
                      key={goal.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      className={`nash-map-node is-${goal.node_type} ${selected ? 'is-selected' : ''}`}
                      style={{ opacity: selected ? 1 : nodeInFocus ? 0.96 : 0.24 }}
                      onClick={() => {
                        setSelectedGraphGoalId(goal.id);
                        setSelectedGraphEdgeId(null);
                        setGraphError(null);
                      }}
                    >
                      <rect
                        x={-pos.width / 2}
                        y={-pos.height / 2}
                        width={pos.width}
                        height={pos.height}
                        rx={18}
                        fill={color}
                        fillOpacity={selected ? 0.36 : 0.2}
                        stroke={selected ? '#292927' : color}
                        strokeWidth={selected ? 2.4 : 1.2}
                      />
                      <text
                        x={-pos.width / 2 + 14}
                        y={-pos.height / 2 + 27}
                        fontSize="18"
                        fill="var(--nash-text)"
                      >
                        {typeIcon}
                      </text>
                      <text
                        x={-pos.width / 2 + 38}
                        y={-pos.height / 2 + 27}
                        fontSize="18"
                        fill="var(--nash-text)"
                      >
                        {typeLabel} · {childrenCount} hijos
                      </text>
                      <text
                        x={-pos.width / 2 + 14}
                        y={-pos.height / 2 + 57}
                        fontSize="18"
                        fill="var(--nash-text)"
                        fontWeight="520"
                      >
                        {pos.titleLines.map((line, index) => (
                          <tspan key={`${goal.id}-${index}`} x={-pos.width / 2 + 14} dy={index === 0 ? 0 : 24}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                      <title>{goal.title}</title>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="border border-[var(--nash-border)] rounded-lg bg-[var(--nash-bg)] p-3 max-h-[460px] overflow-y-auto space-y-3">
              {!selectedGraphGoal && (
                <p className="text-lg text-[var(--nash-text-muted)]">
                  Selecciona un nodo del grafo para editar su carta y gestionar relaciones.
                </p>
              )}

              {selectedGraphGoal && (
                <>
                  {selectedGraphEdge && (
                    <div
                      className="nash-map-selected-edge"
                      style={{ borderColor: EDGE_CATEGORY_COLORS[getEdgeCategory(selectedGraphEdge)] }}
                    >
                      <span>{EDGE_CATEGORY_LABELS[getEdgeCategory(selectedGraphEdge)]}</span>
                      <strong>
                        {graphGoalById.get(selectedGraphEdge.source_goal_id)?.title || `Meta ${selectedGraphEdge.source_goal_id}`}
                        {' -> '}
                        {graphGoalById.get(selectedGraphEdge.target_goal_id)?.title || `Meta ${selectedGraphEdge.target_goal_id}`}
                      </strong>
                      <small>{RELATION_LABELS[selectedGraphEdge.relation_type] || selectedGraphEdge.relation_type}</small>
                      {selectedGraphEdge.note && <p>{selectedGraphEdge.note}</p>}
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-lg uppercase tracking-wide text-[var(--nash-accent)] font-semibold">Nodo seleccionado</p>
                      <h4 className="font-semibold text-lg text-[var(--nash-text)] mt-1">
                        {NODE_TYPE_ICONS[selectedGraphGoal.node_type]} {selectedGraphGoal.title}
                      </h4>
                      <p className="text-lg text-[var(--nash-text-muted)] mt-1">
                        Estado: {STATUS_LABELS[selectedGraphGoal.status]} · Progreso: {selectedGraphGoal.progress_pct}%
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        <span className="text-lg px-2 py-0.5 rounded bg-[var(--nash-prussian-soft)] text-[var(--nash-prussian)]">
                          {getGoalTypeBadge(selectedGraphGoal)}
                        </span>
                        {selectedGraphGoal.node_type === 'goal' && !selectedGraphGoal.parent_goal_id && (goalsGraphLayout.childrenCountById[selectedGraphGoal.id] || 0) > 0 && (
                          <span className="text-lg px-2 py-0.5 rounded bg-[var(--nash-surface)] text-[var(--nash-text-muted)]">
                            Super-goal
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingGraphGoal((prev) => !prev)}
                        className="text-lg px-2 py-1 border border-[var(--nash-border)] rounded hover:bg-[var(--nash-surface)] cursor-pointer"
                      >
                        {editingGraphGoal ? 'Cerrar edición' : 'Editar'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteSelectedGraphGoal}
                        className="text-lg px-2 py-1 border border-[var(--nash-error)] text-[var(--nash-error)] rounded hover:bg-red-50 cursor-pointer"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>

                  {!editingGraphGoal && (
                    <div className="text-lg grid grid-cols-1 gap-1.5">
                      <p><span className="font-medium">Descripción:</span> {selectedGraphGoal.description || '—'}</p>
                      <p><span className="font-medium">Por qué importa:</span> {selectedGraphGoal.why_matters || '—'}</p>
                      <p><span className="font-medium">Tipo:</span> {NODE_TYPE_LABELS[selectedGraphGoal.node_type]}</p>
                      <p><span className="font-medium">Dominio principal:</span> {selectedGraphGoal.domain_code || '—'}</p>
                      <p><span className="font-medium">Tags:</span> {selectedGraphGoal.domain_tags?.join(' | ') || '—'}</p>
                      {nodeSupportsHorizon(selectedGraphGoal.node_type) && (
                        <p><span className="font-medium">Horizonte:</span> {selectedGraphGoal.horizon ? (HORIZON_LABELS[selectedGraphGoal.horizon] || selectedGraphGoal.horizon) : '—'}</p>
                      )}
                      <p><span className="font-medium">Fecha de inicio:</span> {selectedGraphGoal.start_date || '—'}</p>
                      <p><span className="font-medium">Fecha objetivo:</span> {selectedGraphGoal.target_date || '—'}</p>
                      {nodeSupportsCadence(selectedGraphGoal.node_type) && (
                        <p><span className="font-medium">Cadencia:</span> {selectedGraphGoal.cadence_text || '—'}</p>
                      )}
                      {nodeSupportsActionCosts(selectedGraphGoal.node_type) && (
                        <p><span className="font-medium">Costos:</span> Tiempo {selectedGraphGoal.time_cost_min ?? '—'} min · Energía {selectedGraphGoal.energy_cost ?? '—'}/5 · Atención {selectedGraphGoal.attention_cost ?? '—'}/5</p>
                      )}
                      <p><span className="font-medium">Motivación:</span> {selectedGraphGoal.motivation_type ? (MOTIVATION_LABELS[selectedGraphGoal.motivation_type]?.label || selectedGraphGoal.motivation_type) : '—'}</p>
                    </div>
                  )}

                  {editingGraphGoal && goalEditDraft && (
                    <div className="space-y-2 border border-[var(--nash-border)] rounded-lg p-3 bg-[var(--nash-surface)]">
                      <select value={goalEditDraft.node_type} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, node_type: e.target.value as GoalNodeType })} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                        {Object.entries(NODE_TYPE_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                      <input value={goalEditDraft.title} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, title: e.target.value })} placeholder="Título" className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      <textarea value={goalEditDraft.description} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, description: e.target.value })} placeholder="Descripción" rows={2} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      <textarea value={goalEditDraft.why_matters} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, why_matters: e.target.value })} placeholder="Por qué importa" rows={2} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      <input value={goalEditDraft.domain_tags_input} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, domain_tags_input: e.target.value })} placeholder="Tags de dominio (career|music|ai)" className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      <div className="grid grid-cols-1 gap-2">
                        <select value={goalEditDraft.domain_code} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, domain_code: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                          <option value="">Sin dominio principal</option>
                          {domains.map((domain) => (
                            <option key={domain.code} value={domain.code}>{domain.icon} {domain.name_es}</option>
                          ))}
                        </select>
                        {nodeSupportsHorizon(goalEditDraft.node_type) ? (
                          <select value={goalEditDraft.horizon} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, horizon: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                            {!nodeRequiresHorizon(goalEditDraft.node_type) && <option value="">Sin horizonte</option>}
                            {Object.entries(HORIZON_LABELS).map(([key, label]) => (
                              <option key={key} value={key}>{label}</option>
                            ))}
                          </select>
                        ) : (
                          <div className="text-lg px-2 py-1.5 border border-dashed border-[var(--nash-border)] rounded text-[var(--nash-text-muted)]">
                            Este tipo no usa horizonte
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        <input type="date" value={goalEditDraft.start_date} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, start_date: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        <input type="date" value={goalEditDraft.target_date} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, target_date: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      </div>
                      {nodeSupportsCadence(goalEditDraft.node_type) && (
                        <input value={goalEditDraft.cadence_text} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, cadence_text: e.target.value })} placeholder="Cadencia (daily, weekly, 3x/semana...)" className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      )}
                      {nodeSupportsActionCosts(goalEditDraft.node_type) && (
                        <div className="grid grid-cols-1 gap-2">
                          <input value={goalEditDraft.time_cost_min} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, time_cost_min: e.target.value })} placeholder="Tiempo (min)" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                          <input value={goalEditDraft.energy_cost} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, energy_cost: e.target.value })} placeholder="Energía 1-5" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                          <input value={goalEditDraft.attention_cost} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, attention_cost: e.target.value })} placeholder="Atención 1-5" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-2">
                        <select value={goalEditDraft.status} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, status: e.target.value as Goal['status'] })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                          {Object.entries(STATUS_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                          ))}
                        </select>
                        <div />
                      </div>
                      <div>
                        <label className="text-lg text-[var(--nash-text-muted)]">Progreso: {goalEditDraft.progress_pct}%</label>
                        <input type="range" min={0} max={100} value={goalEditDraft.progress_pct} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, progress_pct: Number(e.target.value) })} className="w-full" />
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        <select value={goalEditDraft.motivation_type} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, motivation_type: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                          <option value="">Sin motivación</option>
                          {Object.entries(MOTIVATION_LABELS).map(([key, item]) => (
                            <option key={key} value={key}>{item.label}</option>
                          ))}
                        </select>
                        <select value={goalEditDraft.locus_of_control} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, locus_of_control: e.target.value })} className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg">
                          <option value="">Locus no definido</option>
                          <option value="internal">Interno</option>
                          <option value="external">Externo</option>
                          <option value="mixed">Mixto</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        <input value={goalEditDraft.importance} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, importance: e.target.value })} placeholder="Importancia" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        <input value={goalEditDraft.difficulty} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, difficulty: e.target.value })} placeholder="Dificultad" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        <input value={goalEditDraft.commitment} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, commitment: e.target.value })} placeholder="Compromiso" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        <input value={goalEditDraft.specificity} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, specificity: e.target.value })} placeholder="Especificidad" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        <input value={goalEditDraft.coherence_score} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, coherence_score: e.target.value })} placeholder="Coherencia" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                        <input value={goalEditDraft.priority_rank} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, priority_rank: e.target.value })} placeholder="Prioridad" className="bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      </div>
                      <textarea value={goalEditDraft.nash_opinion} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, nash_opinion: e.target.value })} placeholder="Opinión de Nash" rows={2} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg" />
                      <textarea value={goalEditDraft.conflicts_json} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, conflicts_json: e.target.value })} placeholder='Conflictos JSON' rows={2} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg font-mono" />
                      <textarea value={goalEditDraft.synergies_json} onChange={(e) => setGoalEditDraft({ ...goalEditDraft, synergies_json: e.target.value })} placeholder='Sinergias JSON' rows={2} className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg font-mono" />
                      <div className="flex gap-2">
                        <button type="button" onClick={handleSaveGraphGoalEdits} disabled={savingGraphGoal} className="flex-1 text-lg py-2 bg-[var(--nash-success)] text-white rounded hover:opacity-90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed">
                          {savingGraphGoal ? 'Guardando...' : 'Guardar cambios'}
                        </button>
                        <button type="button" onClick={() => setEditingGraphGoal(false)} className="text-lg py-2 px-3 text-[var(--nash-text-muted)] border border-[var(--nash-border)] rounded hover:bg-[var(--nash-surface)] cursor-pointer">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-lg font-medium text-[var(--nash-text-muted)]">Nodo padre (jerarquía)</label>
                    <select
                      value={selectedGraphGoal.parent_goal_id ?? ''}
                      onChange={(e) => handleUpdateGraphParent(e.target.value)}
                      disabled={updatingParent}
                      className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg"
                    >
                      <option value="">Sin meta padre</option>
                      {graphNodes
                        .filter((goal) => goal.id !== selectedGraphGoal.id && canParentNode(goal.node_type, selectedGraphGoal.node_type))
                        .map((goal) => (
                          <option key={goal.id} value={goal.id}>
                            {NODE_TYPE_ICONS[goal.node_type]} {goal.title}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-2 border border-[var(--nash-border)] rounded-lg p-3 bg-[var(--nash-surface)]">
                    <p className="text-lg font-medium text-[var(--nash-text-muted)]">Crear relación</p>
                    <select
                      value={relationTargetId}
                      onChange={(e) => setRelationTargetId(e.target.value)}
                      className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg"
                    >
                      <option value="">Selecciona meta destino</option>
                      {graphNodes
                        .filter((goal) => goal.id !== selectedGraphGoal.id)
                        .map((goal) => (
                          <option key={goal.id} value={goal.id}>
                            {NODE_TYPE_ICONS[goal.node_type]} {goal.title}
                          </option>
                        ))}
                    </select>

                    <select
                      value={relationType}
                      onChange={(e) => setRelationType(e.target.value as (typeof RELATION_OPTIONS)[number]['value'])}
                      className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg"
                    >
                      {RELATION_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>

                    <input
                      value={relationNote}
                      onChange={(e) => setRelationNote(e.target.value)}
                      placeholder="Nota opcional de la relación"
                      className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-2 py-1.5 text-lg"
                    />

                    <button
                      type="button"
                      onClick={handleCreateGraphRelation}
                      disabled={!relationTargetId || savingRelation}
                      className="w-full text-lg py-2 bg-[var(--nash-accent)] text-white rounded hover:opacity-90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {savingRelation ? 'Creando...' : 'Crear relación'}
                    </button>
                  </div>

                  <div className="space-y-2">
                    <p className="text-lg font-medium text-[var(--nash-text-muted)]">Relaciones del nodo</p>
                    {selectedGraphRelations.length === 0 && (
                      <p className="text-lg text-[var(--nash-text-muted)]">Aún no tiene relaciones.</p>
                    )}
                    {selectedGraphRelations.map((edge) => {
                      const outgoing = edge.source_goal_id === selectedGraphGoal.id;
                      const otherGoalId = outgoing ? edge.target_goal_id : edge.source_goal_id;
                      const otherGoal = graphGoalById.get(otherGoalId);
                      const otherLabel = otherGoal?.title || `Meta ${otherGoalId}`;
                      const edgeColor = EDGE_CATEGORY_COLORS[getEdgeCategory(edge)];

                      return (
                        <div
                          key={edge.id}
                          className={`text-lg border rounded-lg p-2 bg-[var(--nash-bg)] cursor-pointer ${selectedGraphEdgeId === edge.id ? 'ring-2 ring-[var(--nash-accent)]/25' : ''}`}
                          style={{ borderColor: edgeColor }}
                          onClick={() => setSelectedGraphEdgeId(edge.id)}
                        >
                          <p className="font-medium text-[var(--nash-text)]">
                            {outgoing ? '→' : '←'} {RELATION_LABELS[edge.relation_type] || edge.relation_type} {otherLabel}
                          </p>
                          <p className="mt-1" style={{ color: edgeColor }}>
                            {EDGE_CATEGORY_LABELS[getEdgeCategory(edge)]}
                          </p>
                          {edge.note && (
                            <p className="text-[var(--nash-text-muted)] mt-1">{edge.note}</p>
                          )}
                          {edge.kind === 'relation' && edge.relation_id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteGraphRelation(edge.relation_id!)}
                              className="mt-1 text-[var(--nash-error)] hover:underline cursor-pointer"
                            >
                              Eliminar relación
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Goals List */}
      {workspaceView === 'list' && (
      <div className="nash-goals-list space-y-3">
        {goals.length === 0 && (
          <p className="text-[var(--nash-text-muted)] text-center py-8">
            No hay metas con estos filtros. Crea una nueva meta para empezar.
          </p>
        )}

        {goals.map((goal) => (
          <div
            key={goal.id}
            className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg p-4 hover:border-[var(--nash-accent)]/30 transition-colors"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span>{NODE_TYPE_ICONS[goal.node_type]}</span>
                  <h4 className="font-medium text-[var(--nash-text)]">{goal.title}</h4>
                </div>

                {goal.description && (
                  <p className="text-lg text-[var(--nash-text-muted)] mb-2">{goal.description}</p>
                )}

                {goal.why_matters && (
                  <p className="text-lg text-[var(--nash-teal)] mb-2 italic">
                    Por que: {goal.why_matters}
                  </p>
                )}

                <p className="text-lg text-[var(--nash-text-muted)] mb-2">
                  Inicio: {goal.start_date || '—'} · Objetivo: {goal.target_date || '—'}
                </p>
                {goal.node_type === 'system' && (
                  <p className="text-lg text-[var(--nash-text-muted)] mb-2">
                    Cadencia: {goal.cadence_text || '—'}
                  </p>
                )}
                {goal.node_type === 'action' && (
                  <p className="text-lg text-[var(--nash-text-muted)] mb-2">
                    Costos: {goal.time_cost_min ?? '—'} min · Energía {goal.energy_cost ?? '—'}/5 · Atención {goal.attention_cost ?? '—'}/5
                  </p>
                )}

                {/* Progress bar */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="flex-1 h-2 bg-[var(--nash-bg)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--nash-accent)] transition-all"
                      style={{ width: `${goal.progress_pct}%` }}
                    />
                  </div>
                  <span className="text-lg text-[var(--nash-text-muted)] min-w-16 text-right">
                    {goal.progress_pct}%
                  </span>
                </div>

                {/* Tags */}
                <div className="flex flex-wrap gap-2">
                  <span className="text-lg px-2 py-0.5 rounded bg-[var(--nash-prussian-soft)] text-[var(--nash-prussian)]">
                    {getGoalTypeBadge(goal)}
                  </span>
                  {goal.horizon && (
                    <span className="text-lg px-2 py-0.5 rounded bg-[var(--nash-prussian-soft)] text-[var(--nash-prussian)]">
                      {HORIZON_LABELS[goal.horizon]}
                    </span>
                  )}
                  <span className={`text-lg px-2 py-0.5 rounded ${
                    goal.status === 'active' ? 'bg-[var(--nash-teal-soft)] text-[var(--nash-teal)]' :
                    goal.status === 'completed' ? 'bg-green-100 text-green-700' :
                    goal.status === 'paused' ? 'bg-yellow-100 text-yellow-700' :
                    'bg-gray-100 text-gray-600'
                  }`}>
                    {STATUS_LABELS[goal.status]}
                  </span>
                  {goal.motivation_type && (
                    <span
                      className="text-lg px-2 py-0.5 rounded bg-[var(--nash-surface-2)]"
                      style={{ color: MOTIVATION_LABELS[goal.motivation_type]?.color }}
                    >
                      {MOTIVATION_LABELS[goal.motivation_type]?.label}
                    </span>
                  )}
                  {goal.domain_name && (
                    <span className="text-lg px-2 py-0.5 rounded bg-[var(--nash-surface-2)] text-[var(--nash-text-muted)]">
                      {goal.domain_name}
                    </span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-1">
                {goal.status === 'active' && (
                  <>
                    <button
                      onClick={() => handleUpdateProgress(goal.id, Math.min(100, goal.progress_pct + 10))}
                      className="text-lg text-[var(--nash-teal)] hover:underline cursor-pointer"
                      title="Aumentar progreso"
                    >
                      +10%
                    </button>
                    <button
                      onClick={() => handleUpdateGoalStatus(goal.id, 'completed')}
                      className="text-lg text-[var(--nash-success)] hover:underline cursor-pointer"
                    >
                      Completar
                    </button>
                    <button
                      onClick={() => handleUpdateGoalStatus(goal.id, 'paused')}
                      className="text-lg text-[var(--nash-warning)] hover:underline cursor-pointer"
                    >
                      Pausar
                    </button>
                  </>
                )}
                {goal.status === 'paused' && (
                  <button
                    onClick={() => handleUpdateGoalStatus(goal.id, 'active')}
                    className="text-lg text-[var(--nash-teal)] hover:underline cursor-pointer"
                  >
                    Reactivar
                  </button>
                )}
                <button
                  onClick={() => handleDeleteGoal(goal.id)}
                  className="text-lg text-[var(--nash-error)] hover:underline cursor-pointer"
                >
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      )}

      </main>

      {/* Rating Modal */}
      {showRatingModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--nash-bg)] rounded-xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Actualizar Rueda de la Vida</h3>
              <button
                onClick={() => setShowRatingModal(false)}
                className="text-[var(--nash-text-muted)] hover:text-[var(--nash-text)] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-lg text-[var(--nash-text-muted)] mb-4">
              Califica cada area de tu vida del 1 al 10
            </p>

            <div className="space-y-4">
              {domains.map((domain) => (
                <div key={domain.code}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-lg">
                      {domain.icon} {domain.name_es}
                    </span>
                    <span className="text-lg font-bold" style={{ color: domain.color }}>
                      {ratingValues[domain.code] || '-'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={ratingValues[domain.code] || 5}
                    onChange={(e) => handleRatingChange(domain.code, parseInt(e.target.value))}
                    className="w-full"
                    style={{ accentColor: domain.color }}
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowRatingModal(false)}
                className="px-4 py-2 text-lg text-[var(--nash-text-muted)] hover:text-[var(--nash-text)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveRatings}
                disabled={savingRatings}
                className="px-4 py-2 text-lg bg-[var(--nash-accent)] text-white rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                {savingRatings ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Goal Modal */}
      {showGoalModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--nash-bg)] rounded-xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Nuevo Nodo</h3>
              <button
                onClick={() => setShowGoalModal(false)}
                className="text-[var(--nash-text-muted)] hover:text-[var(--nash-text)] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-lg font-medium mb-1">Tipo de nodo</label>
                <select
                  value={newGoal.node_type}
                  onChange={(e) => setNewGoal({ ...newGoal, node_type: e.target.value as GoalNodeType })}
                  className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                >
                  {Object.entries(NODE_TYPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{NODE_TYPE_ICONS[key as GoalNodeType]} {label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-lg font-medium mb-1">Titulo *</label>
                <input
                  type="text"
                  value={newGoal.title}
                  onChange={(e) => setNewGoal({ ...newGoal, title: e.target.value })}
                  placeholder={
                    newGoal.node_type === 'identity'
                      ? 'Ej: Ser una persona calma y estable'
                      : newGoal.node_type === 'system'
                        ? 'Ej: Revisión semanal de carrera'
                        : newGoal.node_type === 'action'
                          ? 'Ej: Postular a 3 roles esta semana'
                          : '¿Qué quieres lograr?'
                  }
                  className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                />
              </div>

              <div>
                <label className="block text-lg font-medium mb-1">Por que es importante (auto-concordancia)</label>
                <textarea
                  value={newGoal.why_matters}
                  onChange={(e) => setNewGoal({ ...newGoal, why_matters: e.target.value })}
                  placeholder="¿Por que quieres esto? ¿Como se conecta con tus valores?"
                  rows={2}
                  className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-lg font-medium mb-1">Dominio</label>
                  <select
                    value={newGoal.domain_code}
                    onChange={(e) => setNewGoal({ ...newGoal, domain_code: e.target.value })}
                    className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                  >
                    <option value="">Sin dominio</option>
                    {domains.map((d) => (
                      <option key={d.code} value={d.code}>{d.icon} {d.name_es}</option>
                    ))}
                  </select>
                </div>

                {nodeSupportsHorizon(newGoal.node_type) ? (
                  <div>
                    <label className="block text-lg font-medium mb-1">Horizonte</label>
                    <select
                      value={newGoal.horizon}
                      onChange={(e) => setNewGoal({ ...newGoal, horizon: e.target.value })}
                      className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                    >
                      {!nodeRequiresHorizon(newGoal.node_type) && <option value="">Sin horizonte</option>}
                      {Object.entries(HORIZON_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end">
                    <div className="w-full text-lg text-[var(--nash-text-muted)] border border-dashed border-[var(--nash-border)] rounded-lg px-3 py-2">
                      Este tipo no usa horizonte.
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-lg font-medium mb-1">Tipo de motivacion</label>
                  <select
                    value={newGoal.motivation_type}
                    onChange={(e) => setNewGoal({ ...newGoal, motivation_type: e.target.value })}
                    className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                  >
                    <option value="">No especificado</option>
                    <option value="intrinsic">Intrinseca (disfruto haciendolo)</option>
                    <option value="identified">Identificada (creo que es importante)</option>
                    <option value="introjected">Introyectada (me sentiria culpable si no)</option>
                    <option value="external">Externa (otros esperan que lo haga)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-lg font-medium mb-1">Fecha de inicio</label>
                  <input
                    type="date"
                    value={newGoal.start_date}
                    onChange={(e) => setNewGoal({ ...newGoal, start_date: e.target.value })}
                    className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                  />
                </div>

                <div>
                  <label className="block text-lg font-medium mb-1">Fecha objetivo</label>
                  <input
                    type="date"
                    value={newGoal.target_date}
                    onChange={(e) => setNewGoal({ ...newGoal, target_date: e.target.value })}
                    className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                  />
                </div>
              </div>

              {nodeSupportsCadence(newGoal.node_type) && (
                <div>
                  <label className="block text-lg font-medium mb-1">Cadencia</label>
                  <input
                    type="text"
                    value={newGoal.cadence_text}
                    onChange={(e) => setNewGoal({ ...newGoal, cadence_text: e.target.value })}
                    placeholder="daily, weekly, 3x/semana..."
                    className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                  />
                </div>
              )}

              {nodeSupportsActionCosts(newGoal.node_type) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-lg font-medium mb-1">Tiempo (min)</label>
                    <input
                      type="number"
                      min="0"
                      value={newGoal.time_cost_min}
                      onChange={(e) => setNewGoal({ ...newGoal, time_cost_min: e.target.value })}
                      className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-lg font-medium mb-1">Energía (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={newGoal.energy_cost}
                      onChange={(e) => setNewGoal({ ...newGoal, energy_cost: e.target.value })}
                      className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-lg font-medium mb-1">Atención (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={newGoal.attention_cost}
                      onChange={(e) => setNewGoal({ ...newGoal, attention_cost: e.target.value })}
                      className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-lg font-medium mb-1">Descripcion</label>
                <textarea
                  value={newGoal.description}
                  onChange={(e) => setNewGoal({ ...newGoal, description: e.target.value })}
                  placeholder="Detalles adicionales..."
                  rows={2}
                  className="w-full bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg px-3 py-2 text-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowGoalModal(false)}
                className="px-4 py-2 text-lg text-[var(--nash-text-muted)] hover:text-[var(--nash-text)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreateGoal}
                disabled={savingGoal || !newGoal.title.trim()}
                className="px-4 py-2 text-lg bg-[var(--nash-accent)] text-white rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                {savingGoal ? 'Creando...' : 'Crear nodo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Goal Discovery Modal */}
      {showDiscovery && (
        <GoalDiscovery
          domains={domains}
          sessionId={discoverySessionId}
          onClose={closeDiscovery}
          onGoalSaved={() => loadData()}
        />
      )}
    </div>
  );
}
