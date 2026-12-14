// 紫微斗数浏览器端确定性解读引擎（纯 ESM，零 node:fs / ajv / yaml 依赖）。
// 严格复现 Node 端 L1 特征派生、L2 格局求值、M3 修正项求值、L4 静态主题合成与 L5 运限激活差分；
// 一致性由 src/utils/ziweiRuntimeEngine.test.mjs 逐字段对拍 Node CLI 门禁保障。

import { MUTAGENS, STEM_MUTAGENS } from './ziweiChart.mjs';

// i18n-ignore-start 内部命盘计算符号常量（与后端 ziwei-cli/v1 契约一致）
const STAR_COLLECTIONS = [
  ['major_stars', 'major'],
  ['minor_stars', 'minor'],
  ['adjective_stars', 'adjective'],
];
const STAR_COLLECTION_KEYS = ['major_stars', 'minor_stars', 'adjective_stars'];
const NATAL_FEATURES = [
  'palace_star_system',
  'palace_branch',
  'relation_set',
  'brightness_state',
  'sanfang_aggregate',
  'jia_palace',
  'flying_mutagen',
  'empty_palace_borrow',
];
const DYNAMIC_FEATURES = ['overlay_map', 'period_mutagen', 'mutagen_stack'];
const AGGREGATE_GROUPS = ['auspicious', 'malefic', 'lucun', 'horse'];
const SUPPORTED_DYNAMIC_SCOPES = ['decadal', 'yearly'];
const LAYER_ORDER = ['natal', ...SUPPORTED_DYNAMIC_SCOPES];
const STRENGTH_ORDER = ['weak', 'medium', 'strong'];
const SCHOOL_RANK = { 'sanhe-core': 0, 'feixing-aux': 1, 'classical-reference': 2 };
const SPECIFICITY_RANK = { star_in_palace: 0, star: 1, mutagen: 2, pattern: 3 };
const PALACE_SUFFIX = '宫';
const MING_PALACE = '命宫';
const HEALTH_PALACE = '疾厄宫';
const ANY_PALACE = '任意宫';
const BODY_PALACE = '身宫';
const LIFE_BODY_PALACE = '命身宫';
const ALL_CHART_LABEL = '全盘';
const MUTAGEN_JI = '忌';
const PERIOD_HIERARCHY_EVIDENCE = [
  'source.feixing-ziwei.p251.decadal-over-yearly',
  'source.mingli-tianji.p409.period-scope',
];
const MUTAGEN_SCOPE_EVIDENCE = ['source.mingli-tianji.p409.period-scope'];
const RELATION_EVIDENCE = [
  'source.feixing-ziwei.p250.relations',
  'source.mingli-tianji.p416.analysis-order',
];
// i18n-ignore-end

let cachedBundlePromise = null;
const preparedCache = new WeakMap();

function mod12(value) {
  return ((value % 12) + 12) % 12;
}

function own(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((k) => [k, canonicalize(value[k])]),
    );
  }
  return value;
}

function valuesEqual(left, right) {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function palaceKey(name) {
  const normalized = String(name || '').trim();
  return normalized.endsWith(PALACE_SUFFIX) ? normalized : `${normalized}${PALACE_SUFFIX}`;
}

export async function loadZiweiKnowledgeBundle() {
  if (!cachedBundlePromise) {
    cachedBundlePromise = import('../generated/ziweiKnowledgeBundle.json', { with: { type: 'json' } })
      .then((mod) => mod.default || mod);
  }
  return cachedBundlePromise;
}

export function prepareKnowledgeBundle(bundle) {
  if (!bundle || typeof bundle !== 'object') {
    throw new Error('ZIWEI_BUNDLE_INVALID');
  }
  if (preparedCache.has(bundle)) return preparedCache.get(bundle);

  const palaceAliases = new Map(Object.entries(bundle.palace_aliases || {}));
  const sources = new Map(Object.entries(bundle.sources || {}));
  const methods = new Map(Object.entries(bundle.feature_methods || {}));
  const templates = new Map(Object.entries(bundle.templates || {}));
  const propositionById = new Map((bundle.propositions || []).map((p) => [p.id, p]));
  const patternById = new Map((bundle.patterns || []).map((p) => [p.id, p]));
  const baseStrengthByProposition = new Map(
    (bundle.propositions || []).map((p) => [p.id, p.claim?.strength || 'medium']),
  );
  const subjectByProposition = new Map(
    (bundle.propositions || []).map((p) => [p.id, p.subject || null]),
  );

  const prepared = {
    raw: bundle,
    palaceAliases,
    sources,
    methods,
    templates,
    propositionById,
    patternById,
    baseStrengthByProposition,
    subjectByProposition,
    starsOntology: bundle.stars_ontology,
    propositions: bundle.propositions || [],
    patterns: bundle.patterns || [],
    answerSlots: bundle.shared_dimensions?.answer_slots || {},
    contentFacets: bundle.shared_dimensions?.content_facets || {},
    bookTitles: bundle.book_titles || {},
  };
  preparedCache.set(bundle, prepared);
  return prepared;
}

function normalizeStar(star = {}) {
  return {
    name: star.name || '',
    type: star.type || '',
    scope: star.scope || '',
    brightness: star.brightness || '',
    mutagen: star.mutagen || '',
  };
}

function normalizePeriod(period) {
  if (!period || !Number.isInteger(period.index) || period.index < 0) return null;
  return {
    index: period.index,
    heavenly_stem: period.heavenlyStem || null,
    earthly_branch: period.earthlyBranch || null,
    palace_keys: Array.isArray(period.palaceNames) ? period.palaceNames.map(palaceKey) : [],
    mutagens: Array.isArray(period.mutagen) ? [...period.mutagen] : [],
    stars: Array.isArray(period.stars) ? period.stars.map((list) => (list || []).map(normalizeStar)) : [],
  };
}

/**
 * 将前端 iztro astrolabe (+ 可选 horoscope) 转换为与 ziwei-cli/v1 完全一致的结构。
 */
export function astrolabeToCliChart(astrolabe, horoscope = null, targetDateTime = null) {
  if (!astrolabe || !Array.isArray(astrolabe.palaces) || astrolabe.palaces.length !== 12) {
    throw new Error('ZIWEI_CHART_INVALID');
  }
  const palaceKeys = astrolabe.palaces.map((p) => palaceKey(p.name));
  const palaces = astrolabe.palaces.map((palace, index) => ({
    palace_key: palaceKeys[index],
    index,
    heavenly_stem: palace.heavenlyStem || null,
    earthly_branch: palace.earthlyBranch || null,
    is_body_palace: Boolean(palace.isBodyPalace),
    is_original_palace: Boolean(palace.isOriginalPalace),
    major_stars: (palace.majorStars || []).map(normalizeStar),
    minor_stars: (palace.minorStars || []).map(normalizeStar),
    adjective_stars: (palace.adjectiveStars || []).map(normalizeStar),
    changsheng12: palace.changsheng12 || null,
    boshi12: palace.boshi12 || null,
    jiangqian12: palace.jiangqian12 || null,
    suiqian12: palace.suiqian12 || null,
    decadal: palace.decadal
      ? {
          start_age: palace.decadal.range?.[0] ?? null,
          end_age: palace.decadal.range?.[1] ?? null,
          heavenly_stem: palace.decadal.heavenlyStem || null,
          earthly_branch: palace.decadal.earthlyBranch || null,
        }
      : null,
    ages: Array.isArray(palace.ages) ? [...palace.ages] : [],
    relations: {
      opposite: palaceKeys[(index + 6) % 12],
      trine: [palaceKeys[(index + 4) % 12], palaceKeys[(index + 8) % 12]],
    },
  }));

  const natalMutagens = Object.fromEntries(MUTAGENS.map((m) => [m, '']));
  palaces
    .flatMap((p) => [...p.major_stars, ...p.minor_stars, ...p.adjective_stars])
    .forEach((star) => {
      if (MUTAGENS.includes(star.mutagen)) natalMutagens[star.mutagen] = star.name;
    });

  const normalizedHoroscope = horoscope
    ? {
        target_datetime: targetDateTime || null,
        decadal: normalizePeriod(horoscope.decadal),
        yearly: normalizePeriod(horoscope.yearly),
        monthly: normalizePeriod(horoscope.monthly),
        daily: normalizePeriod(horoscope.daily),
        hourly: normalizePeriod(horoscope.hourly),
      }
    : null;

  return {
    ok: true,
    schema_version: 'ziwei-cli/v1',
    engine: {
      library: 'iztro',
      school: 'iztro-default',
      calendar: 'solar',
      language: 'zh-CN',
      fix_leap: true,
    },
    natal: {
      solar_date: astrolabe.solarDate,
      lunar_date: astrolabe.lunarDate,
      chinese_date: astrolabe.chineseDate,
      five_elements_class: astrolabe.fiveElementsClass,
      soul: astrolabe.soul,
      body: astrolabe.body,
      soul_palace_branch: astrolabe.earthlyBranchOfSoulPalace,
      body_palace_branch: astrolabe.earthlyBranchOfBodyPalace,
      natal_mutagens: natalMutagens,
      palaces,
    },
    horoscope: normalizedHoroscope,
    warnings: [],
  };
}

// ================= L1 本命特征派生 =================

function buildStarIndex(palaces) {
  const index = new Map();
  palaces.forEach((palace, palaceIndex) => {
    STAR_COLLECTION_KEYS.forEach((collection) => {
      (palace[collection] || []).forEach((star, starIndex) => {
        if (!index.has(star.name)) {
          index.set(star.name, {
            palaceIndex,
            mutagen: star.mutagen || '',
            path: `natal.palaces[${palaceIndex}].${collection}[${starIndex}]`,
          });
        }
      });
    });
  });
  return index;
}

function buildPalaceStarSet(palace) {
  const set = new Set();
  STAR_COLLECTION_KEYS.forEach((collection) => {
    (palace[collection] || []).forEach((star) => set.add(star.name));
  });
  return set;
}

export function deriveNatalFeatureSet(chart, bundle) {
  const kb = prepareKnowledgeBundle(bundle);
  const { methods, starsOntology, palaceAliases } = kb;
  const palaces = chart.natal.palaces;
  const names = palaces.map((p) => palaceAliases.get(p.palace_key) || p.palace_key);
  const starIndex = buildStarIndex(palaces);
  const groupOf = new Map();
  AGGREGATE_GROUPS.forEach((group) => {
    (starsOntology.groups[group] || []).forEach((star) => groupOf.set(star, group));
  });
  const brightnessOrder = starsOntology.brightness_scale.order_high_to_low;
  const features = [];

  function push(feature, palaceIndex, value, paths, extra = {}) {
    const method = methods.get(feature);
    const palace = names[palaceIndex];
    const suffix = extra.id_suffix ? `.${extra.id_suffix}` : '';
    features.push({
      feature_id: `feat.natal.${feature}.${palace}${suffix}`,
      feature,
      scope: 'natal',
      palace,
      ...(extra.star ? { star: extra.star } : {}),
      value,
      origin: { paths: [...new Set(paths)].sort() },
      method: { id: method.id, status: method.status },
    });
  }

  palaces.forEach((palace, palaceIndex) => {
    const palacePath = `natal.palaces[${palaceIndex}]`;
    const majors = palace.major_stars || [];
    const relation = {
      opposite: mod12(palaceIndex + 6),
      trine: [mod12(palaceIndex + 4), mod12(palaceIndex + 8)],
      adjacent: [mod12(palaceIndex - 1), mod12(palaceIndex + 1)],
    };

    push(
      'palace_star_system',
      palaceIndex,
      { stars: majors.map((s) => s.name), empty: majors.length === 0 },
      majors.length ? majors.map((_, idx) => `${palacePath}.major_stars[${idx}]`) : [`${palacePath}.major_stars`],
    );

    push('palace_branch', palaceIndex, { branch: palace.earthly_branch }, [`${palacePath}.earthly_branch`]);

    push(
      'relation_set',
      palaceIndex,
      {
        self: names[palaceIndex],
        opposite: names[relation.opposite],
        trine: relation.trine.map((idx) => names[idx]),
        adjacent: relation.adjacent.map((idx) => names[idx]),
      },
      [`${palacePath}.index`, ...(palace.relations ? [`${palacePath}.relations`] : [])],
    );

    STAR_COLLECTION_KEYS.forEach((collection) => {
      (palace[collection] || []).forEach((star, starIndexPos) => {
        if (!star.brightness) return;
        const pos = brightnessOrder.indexOf(star.brightness);
        if (pos < 0) return;
        push(
          'brightness_state',
          palaceIndex,
          { label: star.brightness, rank: brightnessOrder.length - pos },
          [`${palacePath}.${collection}[${starIndexPos}]`],
          { star: star.name, id_suffix: star.name },
        );
      });
    });

    const members = [
      ['self', palaceIndex],
      ['opposite', relation.opposite],
      ['trine', relation.trine[0]],
      ['trine', relation.trine[1]],
    ];
    const aggregate = Object.fromEntries([...AGGREGATE_GROUPS, 'mutagens'].map((k) => [k, []]));
    const aggregatePaths = [];
    members.forEach(([relationType, memberIndex]) => {
      const member = palaces[memberIndex];
      STAR_COLLECTION_KEYS.forEach((collection) => {
        (member[collection] || []).forEach((star, starIndexPos) => {
          const starPath = `natal.palaces[${memberIndex}].${collection}[${starIndexPos}]`;
          const group = groupOf.get(star.name);
          const base = { star: star.name, palace: names[memberIndex], relation: relationType };
          if (group) {
            aggregate[group].push(base);
            aggregatePaths.push(starPath);
          }
          if (MUTAGENS.includes(star.mutagen)) {
            aggregate.mutagens.push({ ...base, mutagen: star.mutagen });
            aggregatePaths.push(starPath);
          }
        });
      });
    });
    push('sanfang_aggregate', palaceIndex, aggregate, aggregatePaths.length ? aggregatePaths : [palacePath]);

    const [beforeIndex, afterIndex] = relation.adjacent;
    const beforeStars = buildPalaceStarSet(palaces[beforeIndex]);
    const afterStars = buildPalaceStarSet(palaces[afterIndex]);
    const pairs = [];
    const jiaPaths = [];
    (starsOntology.pairs || []).forEach((pair) => {
      const [first, second] = pair.stars;
      const split = (beforeStars.has(first) && afterStars.has(second))
        || (beforeStars.has(second) && afterStars.has(first));
      if (!split) return;
      pairs.push({ pair_id: pair.id, stars: [...pair.stars], group: pair.group });
      pair.stars.forEach((name) => {
        const loc = starIndex.get(name);
        if (loc) jiaPaths.push(loc.path);
      });
    });
    push(
      'jia_palace',
      palaceIndex,
      { before: names[beforeIndex], after: names[afterIndex], pairs },
      jiaPaths.length ? jiaPaths : [`natal.palaces[${beforeIndex}]`, `natal.palaces[${afterIndex}]`],
    );

    const targets = STEM_MUTAGENS[palace.heavenly_stem] || [];
    targets.forEach((starName, mutagenIndex) => {
      const mutagen = MUTAGENS[mutagenIndex];
      const located = starIndex.get(starName);
      if (!located) return;
      const toIndex = located.palaceIndex;
      push(
        'flying_mutagen',
        palaceIndex,
        {
          stem: palace.heavenly_stem,
          mutagen,
          star: starName,
          to_palace: names[toIndex],
          self: toIndex === palaceIndex,
          clash_palace: mutagen === MUTAGEN_JI ? names[mod12(toIndex + 6)] : null,
        },
        [`${palacePath}.heavenly_stem`, located.path],
        { star: starName, id_suffix: mutagen },
      );
    });
  });

  palaces.forEach((palace, palaceIndex) => {
    if ((palace.major_stars || []).length) return;
    const oppositeIndex = mod12(palaceIndex + 6);
    const borrowed = palaces[oppositeIndex].major_stars || [];
    push(
      'empty_palace_borrow',
      palaceIndex,
      { borrowed_from: names[oppositeIndex], stars: borrowed.map((s) => s.name) },
      borrowed.length
        ? borrowed.map((_, idx) => `natal.palaces[${oppositeIndex}].major_stars[${idx}]`)
        : [`natal.palaces[${oppositeIndex}].major_stars`],
    );
  });

  return {
    schema_version: 'ziwei-feature-set/v1',
    scope: 'natal',
    engine: chart.engine || null,
    methods: Object.fromEntries(
      NATAL_FEATURES.map((f) => {
        const m = methods.get(f);
        return [f, { id: m.id, status: m.status, school: m.school }];
      }),
    ),
    features,
  };
}

// ================= M3 特征条件与可执行修正项 =================

function resolveBinding(value, bindings) {
  if (typeof value !== 'string' || !value.startsWith('$')) return value;
  const key = value.slice(1);
  return bindings[key];
}

function readPath(value, pathExpression) {
  if (!pathExpression) return value;
  return String(pathExpression).split('.').reduce(
    (cur, key) => (cur !== null && cur !== undefined && own(Object(cur), key) ? cur[key] : undefined),
    value,
  );
}

function itemMatches(item, expected) {
  if (item === expected) return true;
  if (!item || typeof item !== 'object') return false;
  return item.star === expected || item.pair_id === expected || item.group === expected;
}

function containsValue(actual, expected) {
  if (Array.isArray(actual)) return actual.some((item) => itemMatches(item, expected));
  if (typeof actual === 'string') return actual.includes(expected);
  return false;
}

function compareOp(operator, actual, expected) {
  switch (operator) {
    case 'equals':
      return JSON.stringify(actual) === JSON.stringify(expected);
    case 'contains':
      return containsValue(actual, expected);
    case 'contains_any':
      return expected.some((item) => containsValue(actual, item));
    case 'contains_all':
      return expected.every((item) => containsValue(actual, item));
    case 'gte':
      return Number.isFinite(actual) && actual >= expected;
    case 'lte':
      return Number.isFinite(actual) && actual <= expected;
    case 'count_gte':
      return Array.isArray(actual) && actual.length >= expected;
    case 'exists':
      return actual !== undefined && actual !== null;
    default:
      return false;
  }
}

function evaluateFeatureLeaf(leaf, featureSet, bindings) {
  const palace = resolveBinding(leaf.palace, bindings);
  const star = resolveBinding(leaf.star, bindings);
  const expected = resolveBinding(leaf.value, bindings);
  const candidates = featureSet.features.filter((f) => (
    f.feature === leaf.feature
    && (palace === undefined || f.palace === palace)
    && (star === undefined || f.star === star)
  ));
  if (leaf.operator === 'not_exists') {
    const present = candidates.some((f) => compareOp('exists', readPath(f.value, leaf.path)));
    return present ? null : [];
  }
  const matched = candidates.filter((f) => compareOp(leaf.operator, readPath(f.value, leaf.path), expected));
  return matched.length ? matched.map((f) => f.feature_id) : null;
}

function evaluateFeatureCondition(condition, featureSet, bindings = {}) {
  if (own(condition, 'all')) {
    const groups = condition.all.map((item) => evaluateFeatureCondition(item, featureSet, bindings));
    if (groups.some((g) => g === null)) return null;
    return [...new Set(groups.flat())].sort();
  }
  if (own(condition, 'any')) {
    const groups = condition.any
      .map((item) => evaluateFeatureCondition(item, featureSet, bindings))
      .filter((g) => g !== null);
    return groups.length ? [...new Set(groups.flat())].sort() : null;
  }
  if (own(condition, 'not')) {
    return evaluateFeatureCondition(condition.not, featureSet, bindings) === null ? [] : null;
  }
  return evaluateFeatureLeaf(condition, featureSet, bindings);
}

function collectConditionFeatures(condition, out = new Set()) {
  if (own(condition, 'all')) condition.all.forEach((item) => collectConditionFeatures(item, out));
  else if (own(condition, 'any')) condition.any.forEach((item) => collectConditionFeatures(item, out));
  else if (own(condition, 'not')) collectConditionFeatures(condition.not, out);
  else out.add(condition.feature);
  return out;
}

function evaluateModifiers(proposition, featureSet, { sources, bindings = {} }) {
  const applied = [];
  const skipped = [];
  (proposition.modifiers || []).forEach((modifier) => {
    const unverified = (modifier.evidence || []).filter((id) => sources.get(id)?.ocr_status !== 'visually_verified');
    if (unverified.length) {
      skipped.push({ modifier_id: modifier.id, reason: 'evidence_unverified', details: unverified });
      return;
    }
    const pending = [...collectConditionFeatures(modifier.when)]
      .filter((f) => featureSet.methods?.[f]?.status !== 'reviewed')
      .sort();
    if (pending.length) {
      skipped.push({ modifier_id: modifier.id, reason: 'feature_method_pending_source', details: pending });
      return;
    }
    const matched = evaluateFeatureCondition(modifier.when, featureSet, bindings);
    if (matched === null) {
      skipped.push({ modifier_id: modifier.id, reason: 'condition_not_met' });
      return;
    }
    applied.push({
      modifier_id: modifier.id,
      effect: modifier.effect,
      matched_feature_ids: matched,
      evidence_ids: [...(modifier.evidence || [])],
    });
  });
  return { applied, skipped };
}

// ================= L2 古籍格局求值 =================

function buildPatternPalaceIndex(chart, palaceAliases) {
  const entries = chart.natal.palaces.map((palace, index) => {
    const name = palaceAliases.get(palace.palace_key) || palace.palace_key;
    const stars = new Map();
    const mutagens = new Map();
    STAR_COLLECTION_KEYS.forEach((collection) => {
      (palace[collection] || []).forEach((star, starIndex) => {
        const starPath = `natal.palaces[${index}].${collection}[${starIndex}]`;
        if (!stars.has(star.name)) stars.set(star.name, starPath);
        if (star.mutagen && !mutagens.has(star.mutagen)) {
          mutagens.set(star.mutagen, `${starPath}.mutagen`);
        }
      });
    });
    return {
      index,
      name,
      branch: palace.earthly_branch,
      isBody: Boolean(palace.is_body_palace),
      stars,
      mutagens,
    };
  });
  return {
    entries,
    byName: new Map(entries.map((e) => [e.name, e])),
    byBranch: new Map(entries.map((e) => [e.branch, e])),
    bodyEntry: entries.find((e) => e.isBody) || null,
  };
}

function patternScopeEntries(palaceIndex, anchorEntry, scope) {
  const idx = anchorEntry.index;
  const { entries } = palaceIndex;
  switch (scope) {
    case 'self': return [anchorEntry];
    case 'opposite': return [entries[mod12(idx + 6)]];
    case 'trine': return [entries[mod12(idx + 4)], entries[mod12(idx + 8)]];
    case 'sanfang': return [anchorEntry, entries[mod12(idx + 6)], entries[mod12(idx + 4)], entries[mod12(idx + 8)]];
    case 'adjacent': return [entries[mod12(idx - 1)], entries[mod12(idx + 1)]];
    default: return [];
  }
}

function resolvePatternAnchor(palaceIndex, palaceRef, boundAnchor) {
  if (!palaceRef || palaceRef === '$anchor') return boundAnchor;
  return palaceIndex.byName.get(palaceRef) || null;
}

function evalPatternLeaf(leaf, palaceIndex, boundAnchor) {
  switch (leaf.op) {
    case 'palace_has_stars': {
      const anchor = resolvePatternAnchor(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const targets = patternScopeEntries(palaceIndex, anchor, leaf.scope);
      const hitPaths = [];
      let matchedCount = 0;
      for (const star of leaf.stars) {
        const found = targets.map((e) => e.stars.get(star)).filter(Boolean);
        if (found.length) {
          matchedCount += 1;
          hitPaths.push(...found);
        }
      }
      const ok = leaf.match === 'all' ? matchedCount === leaf.stars.length : matchedCount > 0;
      return ok ? [...new Set(hitPaths)].sort() : null;
    }
    case 'palace_branch_in': {
      const anchor = resolvePatternAnchor(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      return leaf.branches.includes(anchor.branch) ? [`natal.palaces[${anchor.index}].earthly_branch`] : null;
    }
    case 'palace_has_mutagens': {
      const anchor = resolvePatternAnchor(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const targets = patternScopeEntries(palaceIndex, anchor, leaf.scope);
      const hitPaths = [];
      let matchedCount = 0;
      for (const mutagen of leaf.mutagens) {
        const found = targets.map((e) => e.mutagens.get(mutagen)).filter(Boolean);
        if (found.length) {
          matchedCount += 1;
          hitPaths.push(...found);
        }
      }
      const ok = leaf.match === 'all' ? matchedCount === leaf.mutagens.length : matchedCount > 0;
      return ok ? [...new Set(hitPaths)].sort() : null;
    }
    case 'adjacent_pair': {
      const anchor = resolvePatternAnchor(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const [before, after] = patternScopeEntries(palaceIndex, anchor, 'adjacent');
      const [first, second] = leaf.stars;
      if (before.stars.has(first) && after.stars.has(second)) {
        return [before.stars.get(first), after.stars.get(second)].sort();
      }
      if (before.stars.has(second) && after.stars.has(first)) {
        return [before.stars.get(second), after.stars.get(first)].sort();
      }
      return null;
    }
    case 'branch_has_stars': {
      const target = palaceIndex.byBranch.get(leaf.branch);
      if (!target) return null;
      const hitPaths = leaf.stars.map((s) => target.stars.get(s)).filter(Boolean);
      const ok = leaf.match === 'all' ? hitPaths.length === leaf.stars.length : hitPaths.length > 0;
      return ok ? [...new Set(hitPaths)].sort() : null;
    }
    case 'same_palace_stars': {
      for (const entry of palaceIndex.entries) {
        const reqPaths = leaf.required.map((s) => entry.stars.get(s)).filter(Boolean);
        if (reqPaths.length !== leaf.required.length) continue;
        const optPaths = leaf.with_any.map((s) => entry.stars.get(s)).filter(Boolean);
        if (optPaths.length > 0) return [...new Set([...reqPaths, ...optPaths])].sort();
      }
      return null;
    }
    default:
      return null;
  }
}

function evalPatternCondition(condition, palaceIndex, boundAnchor) {
  if (own(condition, 'all')) {
    const parts = condition.all.map((item) => evalPatternCondition(item, palaceIndex, boundAnchor));
    if (parts.some((p) => p === null)) return null;
    return [...new Set(parts.flat())].sort();
  }
  if (own(condition, 'any')) {
    const parts = condition.any
      .map((item) => evalPatternCondition(item, palaceIndex, boundAnchor))
      .filter((p) => p !== null);
    return parts.length ? [...new Set(parts.flat())].sort() : null;
  }
  if (own(condition, 'not')) {
    return evalPatternCondition(condition.not, palaceIndex, boundAnchor) === null ? [] : null;
  }
  return evalPatternLeaf(condition, palaceIndex, boundAnchor);
}

function patternAnchorCandidates(palaceIndex, anchorPalace) {
  if (anchorPalace === ANY_PALACE) return [{ entry: null, label: ALL_CHART_LABEL }];
  if (anchorPalace === BODY_PALACE) {
    return palaceIndex.bodyEntry
      ? [{ entry: palaceIndex.bodyEntry, label: `${palaceIndex.bodyEntry.name}(${BODY_PALACE})` }]
      : [];
  }
  if (anchorPalace === LIFE_BODY_PALACE) {
    const out = [];
    const ming = palaceIndex.byName.get(MING_PALACE);
    if (ming) out.push({ entry: ming, label: MING_PALACE });
    if (palaceIndex.bodyEntry && palaceIndex.bodyEntry !== ming) {
      out.push({ entry: palaceIndex.bodyEntry, label: `${palaceIndex.bodyEntry.name}(${BODY_PALACE})` });
    }
    return out;
  }
  const entry = palaceIndex.byName.get(anchorPalace);
  return entry ? [{ entry, label: entry.name }] : [];
}

export function evaluatePatterns(chart, bundle, { topic = null } = {}) {
  const kb = prepareKnowledgeBundle(bundle);
  const palaceIndex = buildPatternPalaceIndex(chart, kb.palaceAliases);
  const matches = [];

  for (const pattern of kb.patterns) {
    if (pattern.status !== 'reviewed') continue;
    if (topic && !pattern.topics.includes(topic) && !pattern.topics.includes('overall')) continue;

    for (const candidate of patternAnchorCandidates(palaceIndex, pattern.anchor_palace)) {
      const reqPaths = evalPatternCondition(pattern.requires, palaceIndex, candidate.entry);
      if (reqPaths === null) continue;

      let status;
      let brokenByPaths = [];
      const evidenceIds = [...(pattern.evidence?.requires || [])];

      if (pattern.breaks === null) {
        status = 'formed_unverified_breaks';
      } else {
        const breakPaths = evalPatternCondition(pattern.breaks, palaceIndex, candidate.entry);
        if (breakPaths !== null) {
          status = 'broken';
          brokenByPaths = breakPaths;
          evidenceIds.push(...(pattern.evidence?.breaks || []));
        } else {
          status = 'formed';
          evidenceIds.push(...(pattern.evidence?.breaks || []));
        }
      }

      matches.push({
        pattern_id: pattern.id,
        name: pattern.name,
        category: pattern.category,
        school: pattern.school,
        status,
        anchor_palace: candidate.label,
        summary: pattern.summary,
        matched_paths: reqPaths,
        broken_by_paths: brokenByPaths,
        evidence_ids: [...new Set(evidenceIds)],
        confidence: pattern.confidence,
      });
      break;
    }
  }

  return matches.sort((a, b) => a.pattern_id.localeCompare(b.pattern_id));
}

// ================= 事实投影 + 命题匹配 + L4 静态主题合成 =================

function projectChartFacts(chart, kb) {
  const palaces = chart.natal.palaces;
  const names = palaces.map((p) => kb.palaceAliases.get(p.palace_key) || p.palace_key);
  const facts = [];
  const push = (fact, idParts, originPath) => {
    facts.push({
      fact_id: ['fact', 'natal', fact.feature, ...idParts].join('.'),
      scope: 'natal',
      ...fact,
      origin: { path: originPath },
    });
  };

  palaces.forEach((palace, palaceIndex) => {
    const palaceName = names[palaceIndex];
    const palacePath = `natal.palaces[${palaceIndex}]`;
    push({ feature: 'chart_has_palace', palace: palaceName }, [palaceName], palacePath);
    if (palace.is_body_palace) {
      push({ feature: 'palace_role', palace: palaceName, role: 'body_palace' }, [palaceName, 'body_palace'], `${palacePath}.is_body_palace`);
    }
    if (palace.is_original_palace) {
      push({ feature: 'palace_role', palace: palaceName, role: 'origin_palace' }, [palaceName, 'origin_palace'], `${palacePath}.is_original_palace`);
    }
    STAR_COLLECTIONS.forEach(([collection, starClass]) => {
      (palace[collection] || []).forEach((star, starIndex) => {
        const starPath = `${palacePath}.${collection}[${starIndex}]`;
        push({
          feature: 'palace_has_star',
          palace: palaceName,
          star: star.name,
          collection: starClass,
          star_type: star.type || '',
        }, [palaceName, star.name], starPath);
        if (star.brightness) {
          push({
            feature: 'star_brightness',
            palace: palaceName,
            star: star.name,
            value: star.brightness,
          }, [palaceName, star.name], `${starPath}.brightness`);
        }
        if (star.mutagen) {
          push({
            feature: 'star_mutagen',
            palace: palaceName,
            star: star.name,
            mutagen: star.mutagen,
          }, [palaceName, star.name, star.mutagen], `${starPath}.mutagen`);
        }
      });
    });

    const relations = [
      ['opposite', [(palaceIndex + 6) % 12]],
      ['trine', [(palaceIndex + 4) % 12, (palaceIndex + 8) % 12]],
      ['adjacent', [(palaceIndex + 11) % 12, (palaceIndex + 1) % 12]],
    ];
    relations.forEach(([relation, targets]) => {
      targets.forEach((targetIndex) => {
        push({
          feature: 'palace_relation',
          palace: palaceName,
          relation,
          to: names[targetIndex],
        }, [palaceName, relation, names[targetIndex]], `${palacePath}.index`);
      });
    });
  });

  return facts;
}

function uniqueFacts(facts) {
  const seen = new Set();
  return facts.filter((fact) => {
    const key = JSON.stringify(canonicalize(fact));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function conditionMatchFacts(condition, facts) {
  if (own(condition, 'all')) {
    const groups = condition.all.map((item) => conditionMatchFacts(item, facts));
    if (groups.some((m) => m === null)) return null;
    return uniqueFacts(groups.flat());
  }
  if (own(condition, 'any')) {
    const groups = condition.any
      .map((item) => conditionMatchFacts(item, facts))
      .filter((m) => m !== null);
    return groups.length ? uniqueFacts(groups.flat()) : null;
  }
  if (own(condition, 'not')) {
    return conditionMatchFacts(condition.not, facts) === null ? [] : null;
  }
  const matched = facts.filter((fact) => (
    Object.entries(condition).every(([k, v]) => valuesEqual(fact[k], v))
  ));
  return matched.length ? matched : null;
}

function propositionType(proposition) {
  if (proposition.subject?.palace && Array.isArray(proposition.subject?.stars) && proposition.subject.stars.length) {
    return 'star_in_palace';
  }
  if (proposition.subject?.palace) return 'palace';
  if (proposition.subject?.stars) return 'star';
  if (proposition.subject?.mutagens) return 'mutagen';
  return 'period';
}

function modifierBindings(proposition, palace) {
  return {
    matched_palace: palace,
    subject_star: proposition.subject?.stars?.length === 1 ? proposition.subject.stars[0] : undefined,
  };
}

function conclusionDimensions(proposition, template) {
  const { category, subcategories } = template.shared_dimension;
  return (proposition.facet_annotations || [])
    .filter((a) => a.review_status === 'reviewed')
    .filter((a) => (
      !a.category
      || (a.category === category && (!a.subcategory || subcategories.includes(a.subcategory)))
    ))
    .map(({ slot, category: cat, subcategory, facet, polarity }) => ({
      slot,
      ...(cat ? { category: cat } : {}),
      ...(subcategory ? { subcategory } : {}),
      ...(facet ? { facet } : {}),
      polarity,
    }));
}

function computeDimensionCoverage(conclusions, template, kb) {
  const { category, subcategories } = template.shared_dimension;
  const slotCounts = {};
  const coveredFacets = new Set();
  let draftAnnotationCount = 0;
  conclusions.forEach((c) => {
    c.dimensions.forEach((d) => {
      slotCounts[d.slot] = (slotCounts[d.slot] || 0) + 1;
      if (d.facet) coveredFacets.add(`${d.subcategory}.${d.facet}`);
    });
    draftAnnotationCount += (kb.propositionById.get(c.proposition_id)?.facet_annotations || [])
      .filter((a) => a.review_status === 'draft').length;
  });

  const facets = subcategories.flatMap((sub) => (
    (kb.contentFacets[`${category}.${sub}`] || []).map((f) => ({
      subcategory: sub,
      facet: f.id,
      slot: f.slot,
      covered: coveredFacets.has(`${sub}.${f.id}`),
    }))
  ));

  return {
    category,
    subcategories: [...subcategories],
    slots: Object.fromEntries(
      Object.keys(kb.answerSlots).filter((s) => slotCounts[s]).map((s) => [s, slotCounts[s]]),
    ),
    facets,
    uncovered_facets: facets.filter((item) => !item.covered).map((item) => `${item.subcategory}.${item.facet}`),
    draft_annotation_count: draftAnnotationCount,
  };
}

function compareKeys(left, right, useLocale = false) {
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === right[i]) continue;
    if (typeof left[i] === 'number') return left[i] - right[i];
    return useLocale
      ? String(left[i]).localeCompare(String(right[i]), 'zh-CN')
      : String(left[i]).localeCompare(String(right[i]));
  }
  return 0;
}

export function computeEffectiveStrength(baseStrength = 'medium', appliedModifiers = []) {
  const baseIdx = STRENGTH_ORDER.indexOf(baseStrength);
  const start = baseIdx >= 0 ? baseIdx : 1;
  if (!Array.isArray(appliedModifiers) || appliedModifiers.length === 0) return STRENGTH_ORDER[start];
  if (appliedModifiers.some((m) => m.effect === 'negate')) return 'weak';
  let delta = 0;
  for (const m of appliedModifiers) {
    if (m.effect === 'strengthen') delta += 1;
    else if (m.effect === 'weaken') delta -= 1;
  }
  if (delta > 0) return STRENGTH_ORDER[Math.min(2, start + 1)];
  if (delta < 0) return STRENGTH_ORDER[Math.max(0, start - 1)];
  return STRENGTH_ORDER[start];
}

function synthesizeBucket(entries, palacePriority, conflictKey) {
  const sortKey = (item) => {
    const pIdx = palacePriority.indexOf(item.palace);
    return [
      SCHOOL_RANK[item.school] ?? 9,
      SPECIFICITY_RANK[item.kind] ?? 9,
      item.context_role === 'exact_topic' ? 0 : 1,
      pIdx >= 0 ? pIdx : 99,
      item.id,
    ];
  };
  const sorted = [...entries].sort((a, b) => compareKeys(sortKey(a), sortKey(b)));

  const specificByStar = new Map();
  for (const item of sorted) {
    if (item.kind !== 'star_in_palace' || !Array.isArray(item._stars)) continue;
    for (const star of item._stars) {
      if (!specificByStar.has(star)) specificByStar.set(star, item.id);
    }
  }

  const domIdx = sorted.findIndex((item) => item.school === 'sanhe-core');
  const domRaw = domIdx >= 0 ? sorted[domIdx] : null;
  const restRaw = domIdx >= 0 ? sorted.filter((_, idx) => idx !== domIdx) : sorted;

  const strip = (item) => {
    if (!item) return item;
    const { _stars: _s, ...rest } = item;
    return rest;
  };

  const supporting = [];
  const pressure = [];
  for (const item of restRaw) {
    const clean = strip(item);
    if (item.kind === 'star' && Array.isArray(item._stars)) {
      const overriding = item._stars.map((s) => specificByStar.get(s)).find(Boolean);
      if (overriding) clean.demoted_by = overriding;
    }
    if (clean.polarity === 'negative') pressure.push(clean);
    else supporting.push(clean);
  }

  const dominant = strip(domRaw);
  const bucketConflicts = [];
  if (supporting.length > 0 && pressure.length > 0) {
    bucketConflicts.push({
      ...conflictKey,
      resolution_status: 'unresolved',
      positive_ids: supporting.map((item) => item.id),
      negative_ids: pressure.map((item) => item.id),
    });
  }

  const strengthSource = dominant ? [dominant] : [...supporting, ...pressure];
  const maxIdx = strengthSource.reduce(
    (max, item) => Math.max(max, STRENGTH_ORDER.indexOf(item.strength)),
    0,
  );

  return {
    dominant,
    supporting,
    pressure,
    conflicts: bucketConflicts,
    strength: STRENGTH_ORDER[maxIdx],
  };
}

function synthesizeStaticAssessment({ topic, template, conclusions, patterns, dimensionCoverage, kb }) {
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

  const slotBuckets = new Map();
  const ensureSlot = (slot) => {
    if (!slotBuckets.has(slot)) slotBuckets.set(slot, []);
    return slotBuckets.get(slot);
  };
  const facetBuckets = new Map();
  const ensureFacet = (dim) => {
    const key = `${dim.category}.${dim.subcategory}.${dim.facet}`;
    if (!facetBuckets.has(key)) {
      facetBuckets.set(key, {
        category: dim.category,
        subcategory: dim.subcategory,
        facet: dim.facet,
        slot: dim.slot,
        entries: [],
      });
    }
    return facetBuckets.get(key);
  };

  const makeEntry = (conclusion, dim, baseStrength, subject) => {
    const entry = {
      source_type: 'proposition',
      kind: conclusion.kind || 'star',
      id: conclusion.proposition_id,
      palace: conclusion.palace,
      school: conclusion.school,
      context_role: conclusion.context_role,
      polarity: dim.polarity,
      strength: computeEffectiveStrength(baseStrength, conclusion.applied_modifiers),
      applied_modifier_ids: (conclusion.applied_modifiers || []).map((m) => m.modifier_id),
      evidence_ids: [...(conclusion.evidence_ids || [])],
    };
    if (Array.isArray(subject?.stars) && subject.stars.length) entry._stars = subject.stars;
    return entry;
  };

  for (const conclusion of conclusions) {
    if (conclusion.kind === 'palace') continue;
    const baseStrength = kb.baseStrengthByProposition.get(conclusion.proposition_id) || 'medium';
    const subject = kb.subjectByProposition.get(conclusion.proposition_id) || null;
    const seenSlots = new Set();
    const seenFacets = new Set();
    for (const dim of conclusion.dimensions || []) {
      if (!seenSlots.has(dim.slot)) {
        seenSlots.add(dim.slot);
        ensureSlot(dim.slot).push(makeEntry(conclusion, dim, baseStrength, subject));
      }
      if (dim.category && dim.subcategory && dim.facet) {
        const fKey = `${dim.category}.${dim.subcategory}.${dim.facet}`;
        if (!seenFacets.has(fKey)) {
          seenFacets.add(fKey);
          ensureFacet(dim).entries.push(makeEntry(conclusion, dim, baseStrength, subject));
        }
      }
    }
  }

  for (const pattern of patterns) {
    if (pattern.status === 'broken') continue;
    const pEntry = {
      source_type: 'pattern',
      kind: 'pattern',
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
    if (pattern.category === 'auspicious') ensureSlot('support').push(pEntry);
    else if (pattern.category === 'pressure') ensureSlot('constraint').push(pEntry);
  }

  const slots = [];
  const conflicts = [];
  for (const slot of Object.keys(kb.answerSlots)) {
    const entries = slotBuckets.get(slot);
    if (!entries || entries.length === 0) continue;
    const res = synthesizeBucket(entries, palacePriority, { slot });
    conflicts.push(...res.conflicts);
    slots.push({ slot, label: kb.answerSlots[slot].label, ...res });
  }

  const facets = [...facetBuckets.values()]
    .sort((a, b) => `${a.subcategory}.${a.facet}`.localeCompare(`${b.subcategory}.${b.facet}`))
    .map((bucket) => ({
      category: bucket.category,
      subcategory: bucket.subcategory,
      facet: bucket.facet,
      slot: bucket.slot,
      ...synthesizeBucket(bucket.entries, palacePriority, {
        slot: bucket.slot,
        subcategory: bucket.subcategory,
        facet: bucket.facet,
      }),
    }));

  const exactTopicCount = conclusions.filter((c) => c.context_role === 'exact_topic').length;
  const overallContextCount = conclusions.filter((c) => c.context_role === 'overall_context').length;
  const starInPalaceCount = conclusions.filter((c) => c.kind === 'star_in_palace').length;
  const uncoveredFacets = dimensionCoverage?.uncovered_facets || [];

  const limitations = [];
  if (conclusions.length === 0) limitations.push('ZIWEI_NO_REVIEWED_PROPOSITION_MATCHED');
  else if (topic !== 'overall' && exactTopicCount === 0) limitations.push(`ZIWEI_NO_EXACT_TOPIC_PROPOSITION:${topic}`);
  for (const f of uncoveredFacets) limitations.push(`ZIWEI_FACET_NOT_COVERED:${f}`);
  if (patterns.some((p) => p.status === 'formed_unverified_breaks')) limitations.push('ZIWEI_PATTERN_BREAKS_UNVERIFIED');

  let coverageStatus = 'empty';
  if (conclusions.length > 0 || patterns.length > 0) {
    if (conflicts.length > 0) coverageStatus = 'conflicted';
    else if (exactTopicCount > 0) coverageStatus = 'partial';
    else coverageStatus = 'context_only';
  }

  return {
    schema_version: 'ziwei-static-assessment/v1',
    topic,
    focus_palace: focusPalace,
    slots,
    facets,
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
      star_in_palace_count: starInPalaceCount,
      pattern_count: patterns.length,
      facets_total: (dimensionCoverage?.facets || []).length,
      facets_covered: (dimensionCoverage?.facets || []).filter((f) => f.covered).length,
      uncovered_facets: [...uncoveredFacets],
      draft_annotation_count: dimensionCoverage?.draft_annotation_count || 0,
    },
    limitations,
  };
}

export function evaluateTopicReport(chart, topic, bundle, { reportPreset = 'standard' } = {}) {
  const kb = prepareKnowledgeBundle(bundle);
  const template = kb.templates.get(`${topic}:${reportPreset}`);
  if (!template) throw new Error(`REPORT_TOPIC_UNKNOWN:${topic}:${reportPreset}`);

  const facts = projectChartFacts(chart, kb);
  const featureSet = deriveNatalFeatureSet(chart, bundle);

  const conclusions = kb.propositions
    .filter((p) => p.status === 'reviewed')
    .filter((p) => (
      (p.topics.includes(template.topic) || (template.include_overall_context && p.topics.includes('overall')))
      && template.school_order.includes(p.school)
      && template.scope_order.includes(p.scope)
    ))
    .map((p) => {
      const matchedFacts = conditionMatchFacts(p.conditions, facts);
      if (matchedFacts === null) return null;
      const matchedPalaces = new Set(matchedFacts.map((f) => f.palace).filter(Boolean));
      const palace = template.palace_priority.find((name) => matchedPalaces.has(name)) || null;
      if (!palace) return null;
      const modifiers = evaluateModifiers(p, featureSet, {
        sources: kb.sources,
        bindings: modifierBindings(p, palace),
      });
      return {
        proposition_id: p.id,
        context_role: p.topics.includes(template.topic) ? 'exact_topic' : 'overall_context',
        kind: propositionType(p),
        palace,
        text: p.claim.tendency,
        matched_facts: matchedFacts,
        evidence_ids: [...p.evidence],
        school: p.school,
        scope: p.scope,
        confidence: p.confidence,
        risk: p.risk || 'low',
        applied_modifiers: modifiers.applied,
        skipped_modifiers: modifiers.skipped,
        dimensions: conclusionDimensions(p, template),
      };
    })
    .filter(Boolean)
    .sort((left, right) => {
      const keyOf = (c) => {
        const pOrder = template.palace_priority.indexOf(c.palace);
        const rKind = c.kind === 'star_in_palace' ? 'star' : c.kind;
        const rOrder = template.reading_order.indexOf(rKind);
        const sOrder = template.school_order.indexOf(c.school);
        return [
          pOrder < 0 ? Number.MAX_SAFE_INTEGER : pOrder,
          rOrder < 0 ? Number.MAX_SAFE_INTEGER : rOrder,
          c.kind === 'star_in_palace' ? 0 : 1,
          sOrder < 0 ? Number.MAX_SAFE_INTEGER : sOrder,
          c.proposition_id,
        ];
      };
      return compareKeys(keyOf(left), keyOf(right), true);
    });

  const coverage = computeDimensionCoverage(conclusions, template, kb);
  const patterns = template.time_scope === 'natal'
    ? evaluatePatterns(chart, bundle, { topic: template.topic })
    : [];
  const staticAssessment = synthesizeStaticAssessment({
    topic: template.topic,
    template,
    conclusions,
    patterns,
    dimensionCoverage: coverage,
    kb,
  });

  return {
    schema_version: 'ziwei-report-output/v1',
    template_id: template.id,
    topic: template.topic,
    report_preset: template.report_preset,
    time_scope: template.time_scope,
    title: template.title,
    methodology: {
      school_order: [...template.school_order],
      scope_order: [...template.scope_order],
      palace_priority: [...template.palace_priority],
      reading_order: [...template.reading_order],
      safety_policy: template.evidence_policy?.safety_policy || '',
    },
    conclusions,
    patterns,
    static_assessment: staticAssessment,
    dimension_coverage: coverage,
    warnings: [
      ...(chart.warnings || []),
      ...(conclusions.length ? [] : ['ZIWEI_NO_REVIEWED_PROPOSITION_MATCHED']),
    ],
  };
}

// ================= 模块 A：全 12 宫即时星入宫解读 =================

export function formatSourceCitation(sourceId, bundle) {
  const kb = prepareKnowledgeBundle(bundle);
  const src = kb.sources.get(sourceId);
  if (!src) return null;
  const book = kb.bookTitles[src.source_id] || src.source_id;
  return {
    id: src.id,
    book,
    page: src.printed_page,
    title: src.title,
    section: src.section,
  };
}

function resolveModifierHighlightPalaces(modifierId, palaceIndex, palaceIndexByName, sanfang, jia) {
  const suffix = String(modifierId || '').split('.').pop();
  if (suffix === 'jia-malefic' || suffix === 'jia-auspicious') {
    const beforeIdx = palaceIndexByName.get(jia.before);
    const afterIdx = palaceIndexByName.get(jia.after);
    return [beforeIdx, afterIdx].filter((i) => Number.isInteger(i));
  }
  if (suffix === 'sanfang-auspicious') {
    const list = [...(sanfang.auspicious || []), ...(sanfang.lucun || [])];
    const idxs = list.map((item) => palaceIndexByName.get(item.palace)).filter((i) => Number.isInteger(i));
    return [...new Set(idxs)];
  }
  if (suffix === 'sanfang-malefic') {
    const idxs = (sanfang.malefic || []).map((item) => palaceIndexByName.get(item.palace)).filter((i) => Number.isInteger(i));
    return [...new Set(idxs)];
  }
  return [palaceIndex];
}

export function evaluatePalaceInsights(chart, bundle) {
  const kb = prepareKnowledgeBundle(bundle);
  const facts = projectChartFacts(chart, kb);
  const featureSet = deriveNatalFeatureSet(chart, bundle);

  const palaces = chart.natal.palaces;
  const canonicalNames = palaces.map((p) => kb.palaceAliases.get(p.palace_key) || p.palace_key);
  const palaceIndexByName = new Map(canonicalNames.map((name, idx) => [name, idx]));

  const featureMap = new Map();
  featureSet.features.forEach((f) => {
    const key = `${f.feature}:${f.palace}`;
    if (!featureMap.has(key)) featureMap.set(key, f);
  });

  const starInPalaceProps = kb.propositions.filter((p) => (
    p.status === 'reviewed' && propositionType(p) === 'star_in_palace'
  ));

  const byPalace = {};
  const byIndex = [];

  palaces.forEach((palace, palaceIndex) => {
    const canonicalName = canonicalNames[palaceIndex];
    const sanfang = featureMap.get(`sanfang_aggregate:${canonicalName}`)?.value || {
      auspicious: [],
      malefic: [],
      lucun: [],
      horse: [],
      mutagens: [],
    };
    const jia = featureMap.get(`jia_palace:${canonicalName}`)?.value || {
      before: canonicalNames[mod12(palaceIndex - 1)],
      after: canonicalNames[mod12(palaceIndex + 1)],
      pairs: [],
    };
    const borrowFeat = featureMap.get(`empty_palace_borrow:${canonicalName}`)?.value || null;
    const isEmpty = (palace.major_stars || []).length === 0;
    const oppositeIndex = mod12(palaceIndex + 6);

    const hits = [];
    for (const prop of starInPalaceProps) {
      if (prop.subject?.palace !== canonicalName) continue;
      const matchedFacts = conditionMatchFacts(prop.conditions, facts);
      if (matchedFacts === null) continue;
      const mods = evaluateModifiers(prop, featureSet, {
        sources: kb.sources,
        bindings: modifierBindings(prop, canonicalName),
      });
      const modMetaById = new Map((prop.modifiers || []).map((m) => [m.id, m]));
      const appliedModifiers = mods.applied.map((am) => {
        const suffix = am.modifier_id.split('.').pop();
        const def = modMetaById.get(am.modifier_id);
        return {
          modifier_id: am.modifier_id,
          suffix,
          effect: am.effect,
          note: def?.note || '',
          matched_feature_ids: am.matched_feature_ids,
          highlight_palace_indexes: resolveModifierHighlightPalaces(
            am.modifier_id,
            palaceIndex,
            palaceIndexByName,
            sanfang,
            jia,
          ),
        };
      });

      hits.push({
        proposition_id: prop.id,
        title: prop.title || '',
        star: prop.subject?.stars?.[0] || '',
        stars: [...(prop.subject?.stars || [])],
        text: prop.claim.tendency,
        strength: computeEffectiveStrength(prop.claim.strength, mods.applied),
        applied_modifiers: appliedModifiers,
        modifier_notes: prop.modifier_notes || null,
        sources: prop.evidence.map((id) => formatSourceCitation(id, bundle)).filter(Boolean),
      });
    }

    // 按本宫主星先后顺序排列，保证阅读直觉
    const majorOrder = (palace.major_stars || []).map((s) => s.name);
    hits.sort((a, b) => {
      const ia = majorOrder.indexOf(a.star);
      const ib = majorOrder.indexOf(b.star);
      if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return a.proposition_id.localeCompare(b.proposition_id);
    });

    const entry = {
      index: palaceIndex,
      palace_key: canonicalName,
      raw_palace_key: palace.palace_key,
      is_empty: isEmpty,
      is_health_palace: canonicalName === HEALTH_PALACE,
      borrow: isEmpty
        ? {
            borrowed_from: borrowFeat?.borrowed_from || canonicalNames[oppositeIndex],
            opposite_index: oppositeIndex,
            stars: borrowFeat?.stars || (palaces[oppositeIndex].major_stars || []).map((s) => s.name),
          }
        : null,
      hits,
      sanfang,
      jia: {
        ...jia,
        before_index: palaceIndexByName.get(jia.before) ?? mod12(palaceIndex - 1),
        after_index: palaceIndexByName.get(jia.after) ?? mod12(palaceIndex + 1),
      },
    };
    byPalace[canonicalName] = entry;
    byPalace[palace.palace_key] = entry;
    byIndex.push(entry);
  });

  return { byPalace, byIndex, featureSet };
}

// ================= L5 运限动态激活雷达 =================

export function deriveDynamicFeatureSet(chart, bundle, { scopes = SUPPORTED_DYNAMIC_SCOPES } = {}) {
  const kb = prepareKnowledgeBundle(bundle);
  const { methods, palaceAliases } = kb;
  const supported = SUPPORTED_DYNAMIC_SCOPES.filter((s) => scopes.includes(s));
  const unsupportedScopes = scopes.filter((s) => !SUPPORTED_DYNAMIC_SCOPES.includes(s));
  const palaces = chart.natal.palaces;
  const names = palaces.map((p) => palaceAliases.get(p.palace_key) || p.palace_key);
  const natalStars = buildStarIndex(palaces);
  const features = [];
  const snapshots = [];

  function push(scope, feature, palace, value, paths, suffix) {
    const method = methods.get(feature);
    features.push({
      feature_id: `feat.${scope}.${feature}.${palace}${suffix ? `.${suffix}` : ''}`,
      feature,
      scope,
      palace,
      value,
      origin: { paths: [...new Set(paths)].sort() },
      method: { id: method.id, status: method.status },
    });
  }

  const layersByStar = new Map();
  const addLayer = (star, scope, mutagen, path) => {
    if (!layersByStar.has(star)) layersByStar.set(star, []);
    layersByStar.get(star).push({ scope, mutagen, path });
  };
  natalStars.forEach((loc, star) => {
    if (MUTAGENS.includes(loc.mutagen)) addLayer(star, 'natal', loc.mutagen, `${loc.path}.mutagen`);
  });

  supported.forEach((scope) => {
    const snapshot = chart.horoscope?.[scope];
    if (!snapshot) return;
    const snapshotPath = `horoscope.${scope}`;
    const roles = (snapshot.palace_keys || []).map((k) => palaceAliases.get(k) || k);
    if (roles.length !== 12 || roles[snapshot.index] !== MING_PALACE) return;

    snapshots.push({
      scope,
      heavenly_stem: snapshot.heavenly_stem,
      earthly_branch: snapshot.earthly_branch,
      life_palace_maps_to: names[snapshot.index],
      origin: { path: snapshotPath },
    });

    roles.forEach((role, natalIndex) => {
      push(
        scope,
        'overlay_map',
        names[natalIndex],
        { period_role: role, natal_palace: names[natalIndex] },
        [`${snapshotPath}.palace_keys[${natalIndex}]`],
      );
    });

    (snapshot.mutagens || []).forEach((star, mutagenIndex) => {
      const mutagen = MUTAGENS[mutagenIndex];
      const located = natalStars.get(star);
      if (!located) return;
      const mutagenPath = `${snapshotPath}.mutagens[${mutagenIndex}]`;
      push(
        scope,
        'period_mutagen',
        names[located.palaceIndex],
        {
          mutagen,
          star,
          natal_palace: names[located.palaceIndex],
          period_role: roles[located.palaceIndex],
        },
        [mutagenPath, located.path],
        mutagen,
      );
      addLayer(star, scope, mutagen, mutagenPath);
    });
  });

  [...layersByStar.entries()]
    .filter(([, layers]) => layers.length >= 2)
    .sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))
    .forEach(([star, layers]) => {
      const ordered = [...layers].sort((a, b) => LAYER_ORDER.indexOf(a.scope) - LAYER_ORDER.indexOf(b.scope));
      const counts = {};
      ordered.forEach((l) => { counts[l.mutagen] = (counts[l.mutagen] || 0) + 1; });
      const located = natalStars.get(star);
      const scope = ordered[ordered.length - 1].scope;
      push(
        scope,
        'mutagen_stack',
        names[located.palaceIndex],
        {
          star,
          natal_palace: names[located.palaceIndex],
          layers: ordered.map(({ scope: ls, mutagen }) => ({ scope: ls, mutagen })),
          repeated_mutagens: MUTAGENS.filter((m) => counts[m] >= 2),
        },
        ordered.map((l) => l.path),
        star,
      );
    });

  return {
    schema_version: 'ziwei-dynamic-feature-set/v1',
    target_datetime: chart.horoscope?.target_datetime || null,
    scopes: supported,
    unsupported_scopes: unsupportedScopes,
    snapshots,
    methods: Object.fromEntries(
      DYNAMIC_FEATURES.map((f) => {
        const m = methods.get(f);
        return [f, { id: m.id, status: m.status, school: m.school }];
      }),
    ),
    features,
  };
}

function buildFocusRelationMap(chart, focusPalace, palaceAliases) {
  const names = chart.natal.palaces.map((p) => palaceAliases.get(p.palace_key) || p.palace_key);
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

export function evaluateDynamicRadar(chart, topic, year, bundle, { staticAssessment = null } = {}) {
  const kb = prepareKnowledgeBundle(bundle);
  const template = kb.templates.get(`${topic}:standard`);
  if (!template || !chart?.horoscope?.decadal || !chart?.horoscope?.yearly) return null;

  const dynamicFeatureSet = deriveDynamicFeatureSet(chart, bundle);
  const palacePriority = template.palace_priority || [];
  const focusPalace = palacePriority[0] || MING_PALACE;
  const prioritySet = new Set(palacePriority.slice(0, 5));
  const focusRelations = buildFocusRelationMap(chart, focusPalace, kb.palaceAliases);

  const activations = [];
  let seq = 0;
  const nextId = (period) => {
    seq += 1;
    return `activation.${year ?? 'period'}.${topic}.${period}.${seq}`;
  };

  const layersByPalace = new Map();
  const markLayer = (palace, scope, id) => {
    if (!prioritySet.has(palace)) return;
    if (!layersByPalace.has(palace)) layersByPalace.set(palace, { decadal: [], yearly: [] });
    if (layersByPalace.get(palace)[scope]) layersByPalace.get(palace)[scope].push(id);
  };

  const overlayFeatures = dynamicFeatureSet.features.filter((f) => f.feature === 'overlay_map');
  const mutagenFeatures = dynamicFeatureSet.features.filter((f) => f.feature === 'period_mutagen');

  for (const f of overlayFeatures) {
    const scope = f.scope;
    const { period_role: periodRole, natal_palace: natalPalace } = f.value;

    if (periodRole === MING_PALACE) {
      const rel = focusRelations.get(natalPalace) || null;
      if (rel === 'self') {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: 'same_palace',
          role_kind: 'period_life_palace',
          period_role: MING_PALACE,
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markLayer(natalPalace, scope, id);
      } else if (rel === 'opposite' || rel === 'trine' || rel === 'adjacent') {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: rel,
          role_kind: 'period_life_palace',
          period_role: MING_PALACE,
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markLayer(natalPalace, scope, id);
      } else if (prioritySet.has(natalPalace)) {
        const id = nextId(scope);
        activations.push({
          activation_id: id,
          period: scope,
          relation: 'same_palace',
          role_kind: 'period_life_palace',
          period_role: MING_PALACE,
          target_palace: natalPalace,
          focus_palace: focusPalace,
          dynamic_feature_ids: [f.feature_id],
          evidence_ids: [...RELATION_EVIDENCE],
        });
        markLayer(natalPalace, scope, id);
      }
    }

    if (focusPalace !== MING_PALACE && periodRole === focusPalace) {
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
      markLayer(natalPalace, scope, id);
    }
  }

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
    markLayer(natalPalace, scope, id);
  }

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

  const activationSet = {
    schema_version: 'ziwei-activation-set/v1',
    topic,
    year,
    focus_palace: focusPalace,
    period_hierarchy: {
      decadal_over_yearly: true,
      evidence_ids: [...PERIOD_HIERARCHY_EVIDENCE],
    },
    activations,
    limitations: activations.length === 0 ? ['ZIWEI_NO_DYNAMIC_ACTIVATION'] : [],
  };

  const baselineIds = (staticAssessment?.slots || []).flatMap((slot) => [
    ...(slot.dominant ? [slot.dominant.id] : []),
    ...slot.supporting.filter((i) => i.source_type === 'proposition').map((i) => i.id),
    ...slot.pressure.filter((i) => i.source_type === 'proposition').map((i) => i.id),
  ]);

  const activatedPalaces = [...new Set(activations.map((a) => a.target_palace).filter(Boolean))];
  const repeatedFocusPalaces = activations.filter((a) => a.relation === 'repeated_focus').map((a) => a.target_palace);
  const decadalCount = activations.filter((a) => a.period === 'decadal').length;
  const yearlyCount = activations.filter((a) => a.period === 'yearly').length;
  const mutagenHitItems = activations
    .filter((a) => a.relation === 'mutagen_hits')
    .map((a) => ({
      period: a.period,
      mutagen: a.mutagen,
      star: a.star,
      target_palace: a.target_palace,
      label: `${a.period}化${a.mutagen}:${a.star}@${a.target_palace}`, // i18n-ignore 与后端 state_delta.mutagen_hits 协议键一致
    }));

  const deltaLimitations = activations.length > 0 ? ['ZIWEI_NO_REVIEWED_DYNAMIC_PROPOSITION'] : [];
  const stateDelta = {
    schema_version: 'ziwei-state-delta-set/v1',
    topic,
    year,
    deltas: [
      {
        delta_id: `delta.${year ?? 'period'}.${topic}.1`,
        change: activations.length === 0 ? 'unchanged' : 'insufficient_evidence',
        baseline_proposition_ids: [...new Set(baselineIds)],
        activation_ids: activations.map((a) => a.activation_id),
        dynamic_proposition_ids: [],
        activated_palaces: activatedPalaces,
        repeated_focus_palaces: repeatedFocusPalaces,
        activation_counts: {
          decadal: decadalCount,
          yearly: yearlyCount,
          repeated_focus: repeatedFocusPalaces.length,
        },
        mutagen_hits: mutagenHitItems.map((item) => item.label),
        period_hierarchy: activationSet.period_hierarchy,
        limitations: deltaLimitations,
      },
    ],
  };

  const decSnap = dynamicFeatureSet.snapshots.find((s) => s.scope === 'decadal') || null;
  const yrSnap = dynamicFeatureSet.snapshots.find((s) => s.scope === 'yearly') || null;
  const decPalace = chart.natal.palaces[chart.horoscope.decadal.index];

  return {
    dynamic_features: dynamicFeatureSet,
    activation_set: activationSet,
    state_delta: stateDelta,
    mutagen_hit_items: mutagenHitItems,
    decadal_summary: decSnap
      ? {
          ganzhi: `${decSnap.heavenly_stem || ''}${decSnap.earthly_branch || ''}`,
          range: decPalace?.decadal ? [decPalace.decadal.start_age, decPalace.decadal.end_age] : null,
          life_palace: decSnap.life_palace_maps_to,
          mutagens: (chart.horoscope.decadal.mutagens || []).map((star, idx) => ({ mutagen: MUTAGENS[idx], star })),
        }
      : null,
    yearly_summary: yrSnap
      ? {
          year,
          ganzhi: `${yrSnap.heavenly_stem || ''}${yrSnap.earthly_branch || ''}`,
          life_palace: yrSnap.life_palace_maps_to,
          mutagens: (chart.horoscope.yearly.mutagens || []).map((star, idx) => ({ mutagen: MUTAGENS[idx], star })),
        }
      : null,
  };
}
