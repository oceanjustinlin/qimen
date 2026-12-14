'use strict';

/**
 * 紫微 L2 格局层求值器（docs/ziwei-interpretation-model-design.md §5）。
 *
 * 严格门禁：
 * 1. 只读取 ziwei-cli/v1 本命盘面事实（natal），绝不读取运限快照。
 * 2. 所有格局规则必须通过 pattern.schema.json、安全短语检查和视觉复核来源检查。
 * 3. requires 与 breaks 分开绑证；无来源破格条件（breaks=null）时，命中只输出
 *    formed_unverified_breaks，绝不静默判为无破格的 formed。
 * 4. 本批格局来自《飞星紫微斗数》，标为 classical-reference，不覆盖 sanhe-core。
 */

const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const YAML = require('yaml');

const DEFAULT_KNOWLEDGE_ROOT = path.join(__dirname, '..', 'knowledge', 'ziwei');
const PATTERN_SCHEMA_FILE = 'schemas/pattern.schema.json';
const PATTERN_FILES = ['rules/pattern/classical-patterns.yaml'];
const PALACES_FILE = 'ontology/palaces.yaml';
const SAFETY_FILE = 'policies/safety.yaml';
const EXCERPT_FILES = [
  'sources/mingli-tianji/excerpts.jsonl',
  'sources/feixing-ziwei/excerpts.jsonl',
];
const STAR_COLLECTIONS = ['major_stars', 'minor_stars', 'adjective_stars'];

function makePatternError(code, message, details) {
  const error = new Error(message);
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readYaml(filePath) {
  return YAML.parse(fs.readFileSync(filePath, 'utf8'));
}

function readJsonLines(filePath) {
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

function mod12(value) {
  return ((value % 12) + 12) % 12;
}

function loadPatternKnowledge({ knowledgeRoot = DEFAULT_KNOWLEDGE_ROOT } = {}) {
  const schema = readJson(path.join(knowledgeRoot, PATTERN_SCHEMA_FILE));
  const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);
  const sources = new Map(
    EXCERPT_FILES.flatMap((file) => readJsonLines(path.join(knowledgeRoot, file)))
      .map((source) => [source.id, source]),
  );
  const safety = readYaml(path.join(knowledgeRoot, SAFETY_FILE));
  const blockedPhrases = Array.isArray(safety?.blocked_phrases) ? safety.blocked_phrases : [];

  const palaceOntology = readYaml(path.join(knowledgeRoot, PALACES_FILE));
  const palaceAliases = new Map();
  (palaceOntology?.palaces || []).forEach((palace) => {
    palaceAliases.set(palace.id, palace.id);
    palace.aliases.forEach((alias) => palaceAliases.set(alias, palace.id));
  });

  const patterns = [];
  const ids = new Set();

  PATTERN_FILES.forEach((relativePath) => {
    const fullPath = path.join(knowledgeRoot, relativePath);
    if (!fs.existsSync(fullPath)) return;
    const document = readYaml(fullPath);
    if (document?.schema_version !== 'ziwei-patterns/v1' || !Array.isArray(document.patterns)) {
      throw makePatternError('PATTERN_PACK_INVALID', `${relativePath} 的结构或 schema_version 无效。`);
    }
    document.patterns.forEach((pattern) => {
      if (!validate(pattern)) {
        throw makePatternError(
          'PATTERN_RULE_INVALID',
          `${pattern?.id || relativePath} 不符合格局规则 Schema。`,
          validate.errors,
        );
      }
      if (ids.has(pattern.id)) {
        throw makePatternError('PATTERN_RULE_DUPLICATE', `格局规则 ID 重复：${pattern.id}`);
      }
      ids.add(pattern.id);

      const blocked = blockedPhrases.find((phrase) => pattern.summary.includes(phrase));
      if (blocked) {
        throw makePatternError('PATTERN_SAFETY_BLOCKED', `${pattern.id} 命中禁止短语：${blocked}`);
      }

      if (pattern.breaks !== null && pattern.evidence.breaks.length === 0) {
        throw makePatternError('PATTERN_EVIDENCE_MISSING', `${pattern.id} 声明了 breaks 条件但缺少 breaks 来源。`);
      }

      if (pattern.status === 'reviewed') {
        [...pattern.evidence.requires, ...pattern.evidence.breaks].forEach((sourceId) => {
          if (sources.get(sourceId)?.ocr_status !== 'visually_verified') {
            throw makePatternError(
              'PATTERN_SOURCE_UNREVIEWED',
              `${pattern.id} 引用的来源 ${sourceId} 不存在或未完成视觉复核。`,
            );
          }
        });
      }

      patterns.push(pattern);
    });
  });

  return { patterns, palaceAliases, sources };
}

function buildPalaceIndex(chart, palaceAliases) {
  const palaces = chart.natal.palaces;
  const entries = palaces.map((palace, index) => {
    const name = palaceAliases.get(palace.palace_key) || palace.palace_key;
    const stars = new Map();
    const mutagens = new Map();
    STAR_COLLECTIONS.forEach((collection) => {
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

  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const byBranch = new Map(entries.map((entry) => [entry.branch, entry]));
  const bodyEntry = entries.find((entry) => entry.isBody) || null;
  return { entries, byName, byBranch, bodyEntry };
}

function scopeEntries(palaceIndex, anchorEntry, scope) {
  const idx = anchorEntry.index;
  const { entries } = palaceIndex;
  switch (scope) {
    case 'self':
      return [anchorEntry];
    case 'opposite':
      return [entries[mod12(idx + 6)]];
    case 'trine':
      return [entries[mod12(idx + 4)], entries[mod12(idx + 8)]];
    case 'sanfang':
      return [
        anchorEntry,
        entries[mod12(idx + 6)],
        entries[mod12(idx + 4)],
        entries[mod12(idx + 8)],
      ];
    case 'adjacent':
      return [entries[mod12(idx - 1)], entries[mod12(idx + 1)]];
    default:
      throw makePatternError('PATTERN_SCOPE_INVALID', `不支持的格局范围：${scope}`);
  }
}

function resolveAnchorEntry(palaceIndex, palaceRef, boundAnchor) {
  if (!palaceRef || palaceRef === '$anchor') return boundAnchor;
  const entry = palaceIndex.byName.get(palaceRef);
  if (!entry) throw makePatternError('PATTERN_PALACE_UNKNOWN', `格局条件引用未知宫位：${palaceRef}`);
  return entry;
}

function evalLeaf(leaf, palaceIndex, boundAnchor) {
  switch (leaf.op) {
    case 'palace_has_stars': {
      const anchor = resolveAnchorEntry(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const targets = scopeEntries(palaceIndex, anchor, leaf.scope);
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
      const anchor = resolveAnchorEntry(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      return leaf.branches.includes(anchor.branch)
        ? [`natal.palaces[${anchor.index}].earthly_branch`]
        : null;
    }
    case 'palace_has_mutagens': {
      const anchor = resolveAnchorEntry(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const targets = scopeEntries(palaceIndex, anchor, leaf.scope);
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
      const anchor = resolveAnchorEntry(palaceIndex, leaf.palace, boundAnchor);
      if (!anchor) return null;
      const [before, after] = scopeEntries(palaceIndex, anchor, 'adjacent');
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
        if (optPaths.length > 0) {
          return [...new Set([...reqPaths, ...optPaths])].sort();
        }
      }
      return null;
    }
    default:
      throw makePatternError('PATTERN_OP_UNSUPPORTED', `不受支持的格局谓词：${leaf.op}`);
  }
}

function evalCondition(condition, palaceIndex, boundAnchor) {
  if (Object.prototype.hasOwnProperty.call(condition, 'all')) {
    const parts = condition.all.map((item) => evalCondition(item, palaceIndex, boundAnchor));
    if (parts.some((p) => p === null)) return null;
    return [...new Set(parts.flat())].sort();
  }
  if (Object.prototype.hasOwnProperty.call(condition, 'any')) {
    const parts = condition.any
      .map((item) => evalCondition(item, palaceIndex, boundAnchor))
      .filter((p) => p !== null);
    return parts.length ? [...new Set(parts.flat())].sort() : null;
  }
  if (Object.prototype.hasOwnProperty.call(condition, 'not')) {
    return evalCondition(condition.not, palaceIndex, boundAnchor) === null ? [] : null;
  }
  return evalLeaf(condition, palaceIndex, boundAnchor);
}

function anchorCandidates(palaceIndex, anchorPalace) {
  if (anchorPalace === '任意宫') return [{ entry: null, label: '全盘' }];
  if (anchorPalace === '身宫') {
    return palaceIndex.bodyEntry
      ? [{ entry: palaceIndex.bodyEntry, label: `${palaceIndex.bodyEntry.name}(身宫)` }]
      : [];
  }
  if (anchorPalace === '命身宫') {
    const out = [];
    const ming = palaceIndex.byName.get('命宫');
    if (ming) out.push({ entry: ming, label: '命宫' });
    if (palaceIndex.bodyEntry && palaceIndex.bodyEntry !== ming) {
      out.push({ entry: palaceIndex.bodyEntry, label: `${palaceIndex.bodyEntry.name}(身宫)` });
    }
    return out;
  }
  const entry = palaceIndex.byName.get(anchorPalace);
  return entry ? [{ entry, label: entry.name }] : [];
}

/**
 * 求值命盘命中的所有已审核格局。
 * @param {object} chart ziwei-cli/v1 命盘
 * @param {{topic?: string, knowledgeRoot?: string, knowledge?: object}} options
 */
function evaluatePatterns(chart, options = {}) {
  if (!chart || chart.schema_version !== 'ziwei-cli/v1' || !Array.isArray(chart.natal?.palaces) || chart.natal.palaces.length !== 12) {
    throw makePatternError('PATTERN_CHART_INVALID', '格局求值输入必须是完整的 ziwei-cli/v1 命盘。');
  }
  const knowledge = options.knowledge || loadPatternKnowledge(options);
  const { patterns, palaceAliases } = knowledge;
  const palaceIndex = buildPalaceIndex(chart, palaceAliases);
  const topic = options.topic || null;

  const matches = [];

  for (const pattern of patterns) {
    if (pattern.status !== 'reviewed') continue;
    if (topic && !pattern.topics.includes(topic) && !pattern.topics.includes('overall')) continue;

    const candidates = anchorCandidates(palaceIndex, pattern.anchor_palace);
    for (const candidate of candidates) {
      const reqPaths = evalCondition(pattern.requires, palaceIndex, candidate.entry);
      if (reqPaths === null) continue;

      let status;
      let brokenByPaths = [];
      const evidenceIds = [...pattern.evidence.requires];

      if (pattern.breaks === null) {
        status = 'formed_unverified_breaks';
      } else {
        const breakPaths = evalCondition(pattern.breaks, palaceIndex, candidate.entry);
        if (breakPaths !== null) {
          status = 'broken';
          brokenByPaths = breakPaths;
          evidenceIds.push(...pattern.evidence.breaks);
        } else {
          status = 'formed';
          evidenceIds.push(...pattern.evidence.breaks);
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
      break; // 同一格局在命身宫任一命中即记录一次（命宫优先）
    }
  }

  return matches.sort((left, right) => left.pattern_id.localeCompare(right.pattern_id));
}

module.exports = {
  evaluatePatterns,
  loadPatternKnowledge,
};
