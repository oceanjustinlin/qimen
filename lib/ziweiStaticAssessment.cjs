'use strict';

/**
 * 紫微 L4 主题合成层（Stage 6 Static Synthesizer，docs/ziwei-interpretation-model-design.md §8）。
 *
 * 原则：
 * 1. 不打分，只用有序强度标签（weak / medium / strong），由基础强度 + 命中修正项方向推出。
 * 2. 只归组、排序和保留冲突，绝不生成新的命理 claim，也不临场调和冲突。
 * 3. 流派优先级：sanhe-core > feixing-aux > classical-reference；
 *    辅助流派与古籍格局只进入 supporting / pressure，永远不成为 dominant。
 * 4. 5 条宫位命题作为背景入口归入 palace_backgrounds，不参与槽位主导竞争。
 */

const { ANSWER_SLOTS } = require('./divinationDimensions.js');

const STATIC_ASSESSMENT_SCHEMA_VERSION = 'ziwei-static-assessment/v1';
const STRENGTH_ORDER = ['weak', 'medium', 'strong'];
const SCHOOL_RANK = {
  'sanhe-core': 0,
  'feixing-aux': 1,
  'classical-reference': 2,
};

/**
 * 由命题基础强度与已命中的可执行修正项计算有效强度档位（不打分）。
 * @param {'weak'|'medium'|'strong'} baseStrength
 * @param {Array<{effect: string}>} appliedModifiers
 * @returns {'weak'|'medium'|'strong'}
 */
function computeEffectiveStrength(baseStrength = 'medium', appliedModifiers = []) {
  const baseIdx = STRENGTH_ORDER.indexOf(baseStrength);
  const start = baseIdx >= 0 ? baseIdx : 1;
  if (!Array.isArray(appliedModifiers) || appliedModifiers.length === 0) {
    return STRENGTH_ORDER[start];
  }
  if (appliedModifiers.some((m) => m.effect === 'negate')) {
    return 'weak';
  }
  let delta = 0;
  for (const m of appliedModifiers) {
    if (m.effect === 'strengthen') delta += 1;
    else if (m.effect === 'weaken') delta -= 1;
  }
  if (delta > 0) return STRENGTH_ORDER[Math.min(2, start + 1)];
  if (delta < 0) return STRENGTH_ORDER[Math.max(0, start - 1)];
  return STRENGTH_ORDER[start];
}

function itemSortKey(item, palacePriority) {
  const schoolRank = SCHOOL_RANK[item.school] ?? 9;
  const exactRank = item.context_role === 'exact_topic' ? 0 : 1;
  const palaceIdx = palacePriority.indexOf(item.palace);
  const palaceRank = palaceIdx >= 0 ? palaceIdx : 99;
  return [schoolRank, exactRank, palaceRank, item.id];
}

function compareSortKeys(left, right) {
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === right[i]) continue;
    if (typeof left[i] === 'number') return left[i] - right[i];
    return String(left[i]).localeCompare(String(right[i]));
  }
  return 0;
}

function buildConclusionEntry(conclusion, dimension, baseStrength) {
  const strength = computeEffectiveStrength(baseStrength, conclusion.applied_modifiers);
  return {
    source_type: 'proposition',
    id: conclusion.proposition_id,
    palace: conclusion.palace,
    school: conclusion.school,
    context_role: conclusion.context_role,
    polarity: dimension.polarity,
    strength,
    applied_modifier_ids: (conclusion.applied_modifiers || []).map((m) => m.modifier_id),
    evidence_ids: [...(conclusion.evidence_ids || [])],
  };
}

function buildPatternEntry(pattern) {
  return {
    source_type: 'pattern',
    id: pattern.pattern_id,
    name: pattern.name,
    palace: pattern.anchor_palace,
    school: pattern.school,
    context_role: 'pattern_clue',
    pattern_status: pattern.status,
    polarity: pattern.category === 'pressure' ? 'negative' : 'positive',
    strength: pattern.status === 'formed' ? 'medium' : 'weak',
    evidence_ids: [...(pattern.evidence_ids || [])],
  };
}

/**
 * 合成主题静态评估 StaticAssessment/v1。
 * @param {{
 *   topic: string,
 *   template: object,
 *   conclusions: Array<object>,
 *   patterns?: Array<object>,
 *   dimensionCoverage: object,
 *   baseStrengthByProposition?: Map<string, string>,
 * }} params
 */
function synthesizeStaticAssessment({
  topic,
  template,
  conclusions = [],
  patterns = [],
  dimensionCoverage,
  baseStrengthByProposition = new Map(),
}) {
  const palacePriority = template?.palace_priority || [];
  const focusPalace = palacePriority[0] || null;

  const palaceBackgrounds = conclusions
    .filter((c) => c.kind === 'palace')
    .map((c) => ({
      proposition_id: c.proposition_id,
      palace: c.palace,
      text: c.text,
      evidence_ids: [...(c.evidence_ids || [])],
    }));

  // 按共享答案槽位归组（仅使用已审核的 dimensions）
  const buckets = new Map();
  const ensureBucket = (slot) => {
    if (!buckets.has(slot)) buckets.set(slot, []);
    return buckets.get(slot);
  };

  for (const conclusion of conclusions) {
    if (conclusion.kind === 'palace') continue;
    const baseStrength = baseStrengthByProposition.get(conclusion.proposition_id) || 'medium';
    const seenSlots = new Set();
    for (const dim of conclusion.dimensions || []) {
      if (seenSlots.has(dim.slot)) continue;
      seenSlots.add(dim.slot);
      ensureBucket(dim.slot).push(buildConclusionEntry(conclusion, dim, baseStrength));
    }
  }

  // L2 格局（classical-reference）作为辅助线索进入 support / constraint，破格的格局不作为正向支撑
  for (const pattern of patterns) {
    if (pattern.status === 'broken') continue;
    if (pattern.category === 'auspicious') {
      ensureBucket('support').push(buildPatternEntry(pattern));
    } else if (pattern.category === 'pressure') {
      ensureBucket('constraint').push(buildPatternEntry(pattern));
    }
  }

  const slots = [];
  const conflicts = [];

  for (const slot of Object.keys(ANSWER_SLOTS)) {
    const entries = buckets.get(slot);
    if (!entries || entries.length === 0) continue;

    const sorted = [...entries].sort((a, b) => compareSortKeys(
      itemSortKey(a, palacePriority),
      itemSortKey(b, palacePriority),
    ));

    // 门禁：只有 sanhe-core 可以成为 dominant；辅助流派与古籍格局只能进入 supporting / pressure
    const dominantIndex = sorted.findIndex((item) => item.school === 'sanhe-core');
    const dominant = dominantIndex >= 0 ? sorted[dominantIndex] : null;
    const rest = dominantIndex >= 0
      ? sorted.filter((_, idx) => idx !== dominantIndex)
      : sorted;

    const supporting = [];
    const pressure = [];
    for (const item of rest) {
      if (item.polarity === 'negative') pressure.push(item);
      else supporting.push(item);
    }

    const slotConflicts = [];
    if (supporting.length > 0 && pressure.length > 0) {
      const conflict = {
        slot,
        resolution_status: 'unresolved',
        positive_ids: supporting.map((item) => item.id),
        negative_ids: pressure.map((item) => item.id),
      };
      slotConflicts.push(conflict);
      conflicts.push(conflict);
    }

    // 槽位总体强度取该槽位内最高有效强度（无 dominant 时取 supporting/pressure 中的最高档）
    const strengthSource = dominant ? [dominant] : rest;
    const maxStrengthIdx = strengthSource.reduce(
      (max, item) => Math.max(max, STRENGTH_ORDER.indexOf(item.strength)),
      0,
    );

    slots.push({
      slot,
      label: ANSWER_SLOTS[slot].label,
      dominant,
      supporting,
      pressure,
      conflicts: slotConflicts,
      strength: STRENGTH_ORDER[maxStrengthIdx],
    });
  }

  const exactTopicCount = conclusions.filter((c) => c.context_role === 'exact_topic').length;
  const overallContextCount = conclusions.filter((c) => c.context_role === 'overall_context').length;
  const uncoveredFacets = dimensionCoverage?.uncovered_facets || [];

  const limitations = [];
  if (conclusions.length === 0) {
    limitations.push('ZIWEI_NO_REVIEWED_PROPOSITION_MATCHED');
  } else if (topic !== 'overall' && exactTopicCount === 0) {
    limitations.push(`ZIWEI_NO_EXACT_TOPIC_PROPOSITION:${topic}`);
  }
  for (const facet of uncoveredFacets) {
    limitations.push(`ZIWEI_FACET_NOT_COVERED:${facet}`);
  }
  if (patterns.some((p) => p.status === 'formed_unverified_breaks')) {
    limitations.push('ZIWEI_PATTERN_BREAKS_UNVERIFIED');
  }

  let coverageStatus = 'empty';
  if (conclusions.length > 0 || patterns.length > 0) {
    if (conflicts.length > 0) coverageStatus = 'conflicted';
    else if (exactTopicCount > 0) coverageStatus = 'partial';
    else coverageStatus = 'context_only';
  }

  return {
    schema_version: STATIC_ASSESSMENT_SCHEMA_VERSION,
    topic,
    focus_palace: focusPalace,
    slots,
    palace_backgrounds: palaceBackgrounds,
    patterns: patterns.map((p) => ({
      pattern_id: p.pattern_id,
      name: p.name,
      category: p.category,
      school: p.school,
      status: p.status,
      anchor_palace: p.anchor_palace,
    })),
    conflicts,
    coverage: {
      status: coverageStatus,
      exact_topic_count: exactTopicCount,
      overall_context_count: overallContextCount,
      pattern_count: patterns.length,
      facets_total: (dimensionCoverage?.facets || []).length,
      facets_covered: (dimensionCoverage?.facets || []).filter((f) => f.covered).length,
      uncovered_facets: [...uncoveredFacets],
      draft_annotation_count: dimensionCoverage?.draft_annotation_count || 0,
    },
    limitations,
  };
}

module.exports = {
  STATIC_ASSESSMENT_SCHEMA_VERSION,
  STRENGTH_ORDER,
  computeEffectiveStrength,
  synthesizeStaticAssessment,
};
