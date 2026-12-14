'use strict';

/**
 * 紫微 L5 动态激活与状态差分层（Stage 8 Activation Resolver + Stage 9 State Delta Synthesizer）。
 *
 * 严格遵循 PRD §6 Stage 8–9 与 docs/ziwei-interpretation-model-design.md §9：
 * 1. 只识别许可的 6 类连接：same_palace / opposite / trine / adjacent / mutagen_hits / repeated_focus。
 * 2. 遵循“大限重于流年”（source.feixing-ziwei.p251.decadal-over-yearly）与四化层级作用域（source.mingli-tianji.p409.period-scope）。
 * 3. 无已审核动态命题时，有激活的年份状态必须为 insufficient_evidence（只报告“主题被激活”与激活路径），绝不补写流年吉凶。
 */

const ACTIVATION_SCHEMA_VERSION = 'ziwei-activation-set/v1';
const STATE_DELTA_SCHEMA_VERSION = 'ziwei-state-delta-set/v1';
const PERIOD_HIERARCHY_EVIDENCE = [
  'source.feixing-ziwei.p251.decadal-over-yearly',
  'source.mingli-tianji.p409.period-scope',
];
const MUTAGEN_SCOPE_EVIDENCE = ['source.mingli-tianji.p409.period-scope'];
const RELATION_EVIDENCE = [
  'source.feixing-ziwei.p250.relations',
  'source.mingli-tianji.p416.analysis-order',
];

function mod12(value) {
  return ((value % 12) + 12) % 12;
}

function buildFocusRelationMap(chart, focusPalace, palaceAliases) {
  const palaces = chart.natal.palaces;
  const names = palaces.map((p) => palaceAliases.get(p.palace_key) || p.palace_key);
  const focusIdx = names.indexOf(focusPalace);
  const map = new Map();
  if (focusIdx < 0) return map;
  map.set(names[focusIdx], 'self');
  map.set(names[mod12(focusIdx + 6)], 'opposite');
  map.set(names[mod12(focusIdx + 4)], 'trine');
  map.set(names[mod12(focusIdx + 8)], 'trine');
  map.set(names[mod12(focusIdx - 1)], 'adjacent');
  map.set(names[mod12(focusIdx + 1)], 'adjacent');
  return map;
}

/**
 * Stage 8：将大限、流年的动态派生特征与本命主题宫关系网对齐，输出 ActivationSet/v1。
 * @param {{
 *   chart: object,
 *   topic: string,
 *   year?: number,
 *   template: object,
 *   dynamicFeatureSet: object,
 *   palaceAliases?: Map<string, string>,
 * }} params
 */
function resolveActivations({
  chart,
  topic,
  year = null,
  template,
  dynamicFeatureSet,
  palaceAliases = new Map(),
}) {
  const palacePriority = template?.palace_priority || [];
  const focusPalace = palacePriority[0] || '命宫';
  const prioritySet = new Set(palacePriority.slice(0, 5));
  const focusRelations = buildFocusRelationMap(chart, focusPalace, palaceAliases);

  const activations = [];
  let seq = 0;
  const nextId = (period) => {
    seq += 1;
    return `activation.${year ?? 'period'}.${topic}.${period}.${seq}`;
  };

  // 记录每个本命重点宫被哪些时间层激活（用于识别 repeated_focus）
  const layersByPalace = new Map();
  const markPalaceLayer = (palace, scope, activationId) => {
    if (!prioritySet.has(palace)) return;
    if (!layersByPalace.has(palace)) {
      layersByPalace.set(palace, { decadal: [], yearly: [] });
    }
    const bucket = layersByPalace.get(palace);
    if (bucket[scope]) bucket[scope].push(activationId);
  };

  const features = dynamicFeatureSet?.features || [];
  const overlayFeatures = features.filter((f) => f.feature === 'overlay_map');
  const mutagenFeatures = features.filter((f) => f.feature === 'period_mutagen');

  // 1) 运限命宫与主题宫叠宫 / 对宫 / 三方 / 邻宫
  for (const f of overlayFeatures) {
    const scope = f.scope; // decadal | yearly
    const { period_role: periodRole, natal_palace: natalPalace } = f.value;

    // 1a) 运限命宫落入本命主宫关系网或主题优先宫
    if (periodRole === '命宫') {
      const rel = focusRelations.get(natalPalace) || null;
      if (rel === 'self') {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: 'same_palace',
          role_kind: 'period_life_palace',
          period_role: '命宫',
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markPalaceLayer(natalPalace, scope, id);
      } else if (rel === 'opposite' || rel === 'trine' || rel === 'adjacent') {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: rel,
          role_kind: 'period_life_palace',
          period_role: '命宫',
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markPalaceLayer(natalPalace, scope, id);
      } else if (prioritySet.has(natalPalace)) {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: 'same_palace',
          role_kind: 'period_life_palace',
          period_role: '命宫',
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markPalaceLayer(natalPalace, scope, id);
      }
    }

    // 1b) 非 overall 主题时：运限主题宫（如大限官禄/流年官禄）叠入本命哪宫
    if (focusPalace !== '命宫' && periodRole === focusPalace) {
      const id = nextId(scope);
      activations.push({
        activation_id: id,
        period: scope,
        relation: 'same_palace',
        role_kind: 'period_topic_palace',
        period_role: periodRole,
        target_palace: natalPalace,
        focus_palace: focusPalace,
        in_priority_palaces: prioritySet.has(natalPalace),
        dynamic_feature_ids: [f.feature_id],
        evidence_ids: [...RELATION_EVIDENCE],
      });
      markPalaceLayer(natalPalace, scope, id);
    }
  }

  // 2) 运限四化落入主题主宫三方四正或主题重点宫（mutagen_hits）
  for (const f of mutagenFeatures) {
    const scope = f.scope;
    const { mutagen, star, natal_palace: natalPalace, period_role: periodRole } = f.value;
    const rel = focusRelations.get(natalPalace) || null;
    const hitsSanfang = rel === 'self' || rel === 'opposite' || rel === 'trine';
    const hitsPriority = prioritySet.has(natalPalace);
    if (!hitsSanfang && !hitsPriority) continue;

    const id = nextId(scope);
    activations.push({
      activation_id: id,
      period: scope,
      relation: 'mutagen_hits',
      mutagen,
      star,
      target_palace: natalPalace,
      period_role: periodRole,
      relation_to_focus: rel || 'priority_palace',
      focus_palace: focusPalace,
      dynamic_feature_ids: [f.feature_id],
      evidence_ids: [...MUTAGEN_SCOPE_EVIDENCE],
    });
    markPalaceLayer(natalPalace, scope, id);
  }

  // 3) 大限与流年双重引动同一本命重点宫（repeated_focus）
  for (const [palace, layers] of layersByPalace.entries()) {
    if (layers.decadal.length > 0 && layers.yearly.length > 0) {
      const id = nextId('cross');
      activations.push({
        activation_id: id,
        period: 'cross_period',
        relation: 'repeated_focus',
        target_palace: palace,
        focus_palace: focusPalace,
        decadal_activation_ids: [...layers.decadal],
        yearly_activation_ids: [...layers.yearly],
        evidence_ids: [...PERIOD_HIERARCHY_EVIDENCE],
      });
    }
  }

  const limitations = [];
  if (activations.length === 0) {
    limitations.push('ZIWEI_NO_DYNAMIC_ACTIVATION');
  }

  return {
    schema_version: ACTIVATION_SCHEMA_VERSION,
    topic,
    year,
    focus_palace: focusPalace,
    period_hierarchy: {
      decadal_over_yearly: true,
      evidence_ids: [...PERIOD_HIERARCHY_EVIDENCE],
    },
    activations,
    limitations,
  };
}

/**
 * Stage 9：把动态激活与动态命题作用到 StaticAssessment，输出 StateDelta/v1。
 * 无已审核动态命题时，凡有激活均严格返回 insufficient_evidence，不补写吉凶。
 */
function synthesizeStateDelta({
  topic,
  year = null,
  staticAssessment,
  activationSet,
  annualReport = null,
}) {
  const activations = activationSet?.activations || [];
  const dynamicConclusions = annualReport?.conclusions || [];
  const baselinePropositionIds = (staticAssessment?.slots || [])
    .flatMap((slot) => [
      ...(slot.dominant ? [slot.dominant.id] : []),
      ...slot.supporting.filter((i) => i.source_type === 'proposition').map((i) => i.id),
      ...slot.pressure.filter((i) => i.source_type === 'proposition').map((i) => i.id),
    ]);
  const uniqueBaselineIds = [...new Set(baselinePropositionIds)];

  const activatedPalaces = [...new Set(activations.map((a) => a.target_palace).filter(Boolean))];
  const repeatedFocusPalaces = activations
    .filter((a) => a.relation === 'repeated_focus')
    .map((a) => a.target_palace);

  let change;
  const limitations = [];

  if (activations.length === 0) {
    change = 'unchanged';
  } else if (dynamicConclusions.length === 0) {
    change = 'insufficient_evidence';
    limitations.push('ZIWEI_NO_REVIEWED_DYNAMIC_PROPOSITION');
  } else {
    const polarities = new Set(
      dynamicConclusions.flatMap((c) => (c.dimensions || []).map((d) => d.polarity)),
    );
    const hasRedirect = dynamicConclusions.some((c) => (
      (c.applied_modifiers || []).some((m) => m.effect === 'redirect')
    ));
    if (polarities.has('positive') && polarities.has('negative')) change = 'conflicted';
    else if (hasRedirect) change = 'redirected';
    else if (polarities.has('positive')) change = 'strengthened';
    else if (polarities.has('negative')) change = 'weakened';
    else {
      change = 'insufficient_evidence';
      limitations.push('ZIWEI_DYNAMIC_POLARITY_UNSPECIFIED');
    }
  }

  const decadalCount = activations.filter((a) => a.period === 'decadal').length;
  const yearlyCount = activations.filter((a) => a.period === 'yearly').length;
  const mutagenHits = activations
    .filter((a) => a.relation === 'mutagen_hits')
    .map((a) => `${a.period}化${a.mutagen}:${a.star}@${a.target_palace}`);

  return {
    schema_version: STATE_DELTA_SCHEMA_VERSION,
    topic,
    year,
    deltas: [
      {
        delta_id: `delta.${year ?? 'period'}.${topic}.1`,
        change,
        baseline_proposition_ids: uniqueBaselineIds,
        activation_ids: activations.map((a) => a.activation_id),
        dynamic_proposition_ids: dynamicConclusions.map((c) => c.proposition_id),
        activated_palaces: activatedPalaces,
        repeated_focus_palaces: repeatedFocusPalaces,
        activation_counts: {
          decadal: decadalCount,
          yearly: yearlyCount,
          repeated_focus: repeatedFocusPalaces.length,
        },
        mutagen_hits: mutagenHits,
        period_hierarchy: activationSet?.period_hierarchy || {
          decadal_over_yearly: true,
          evidence_ids: [...PERIOD_HIERARCHY_EVIDENCE],
        },
        limitations,
      },
    ],
  };
}

module.exports = {
  ACTIVATION_SCHEMA_VERSION,
  STATE_DELTA_SCHEMA_VERSION,
  PERIOD_HIERARCHY_EVIDENCE,
  resolveActivations,
  synthesizeStateDelta,
};
