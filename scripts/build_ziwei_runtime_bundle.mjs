#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { getKnowledge } = require('./ziwei_report_evidence.cjs');
const { ANSWER_SLOTS, CONTENT_FACETS } = require('../lib/divinationDimensions.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_OUTPUT_PATH = path.join(ROOT, 'src', 'generated', 'ziweiKnowledgeBundle.json');

const BOOK_TITLES = {
  'mingli-tianji': '《命理天机》',
  'feixing-ziwei': '《飞星紫微斗数》',
};

const FORBIDDEN_EXCERPT_KEYS = ['ocr_text', 'corrected_text', 'correction_notes'];

function sanitizeSource(source) {
  const clean = {
    id: source.id,
    source_id: source.source_id,
    title: source.title || '',
    printed_page: source.printed_page ?? null,
    section: source.section || '',
    ocr_status: source.ocr_status || '',
  };
  for (const key of FORBIDDEN_EXCERPT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(clean, key)) {
      throw new Error(`脱敏失败：来源 ${source.id} 仍包含禁止字段 ${key}`);
    }
  }
  return clean;
}

function slimProposition(p) {
  return {
    id: p.id,
    title: p.title || '',
    school: p.school,
    scope: p.scope,
    topics: [...(p.topics || [])],
    subject: p.subject,
    conditions: p.conditions,
    claim: p.claim,
    modifiers: p.modifiers || [],
    modifier_notes: p.modifier_notes || null,
    evidence: [...(p.evidence || [])],
    facet_annotations: p.facet_annotations || [],
    confidence: p.confidence || 'medium',
    risk: p.risk || 'low',
    status: p.status,
  };
}

function slimPattern(p) {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    school: p.school,
    topics: [...(p.topics || [])],
    anchor_palace: p.anchor_palace,
    requires: p.requires,
    breaks: p.breaks ?? null,
    summary: p.summary,
    evidence: p.evidence,
    confidence: p.confidence || 'medium',
    status: p.status,
  };
}

/**
 * 构建供前端（浏览器）运行的纯确定性脱敏知识包。
 * 直接复用 scripts/ziwei_report_evidence.cjs 的 getKnowledge()，天然经过全部 Schema、安全与视觉复核门禁。
 */
export function buildZiweiRuntimeBundle({ knowledgeRoot } = {}) {
  const knowledge = getKnowledge(knowledgeRoot);

  // 1. 宫位别名映射（排序键确保确定性输出）
  const palaceAliases = Object.fromEntries(
    [...knowledge.palaceAliases.entries()].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')),
  );

  // 2. 星曜本体（亮度等级、星群分组、夹宫成对表）
  const starsOntology = {
    brightness_scale: {
      order_high_to_low: [...knowledge.featureKnowledge.starsOntology.brightness_scale.order_high_to_low],
      status: knowledge.featureKnowledge.starsOntology.brightness_scale.status,
    },
    groups: knowledge.featureKnowledge.starsOntology.groups,
    pairs: knowledge.featureKnowledge.starsOntology.pairs,
  };

  // 3. 特征派生方法元数据
  const featureMethods = Object.fromEntries(
    [...knowledge.featureKnowledge.methods.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([feature, method]) => [
        feature,
        { id: method.id, feature: method.feature, status: method.status, school: method.school },
      ]),
  );

  // 4. 报告模板
  const templates = Object.fromEntries(
    [...knowledge.templates.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, tpl]) => [key, tpl]),
  );

  // 5. 仅收录 reviewed 且风险允许发布的解释命题
  const propositions = knowledge.propositions
    .filter((p) => p.status === 'reviewed' && p.risk !== 'high' && p.risk !== 'prohibited')
    .map(slimProposition)
    .sort((a, b) => a.id.localeCompare(b.id));

  // 6. 仅收录 reviewed 的古典格局
  const patterns = knowledge.patternKnowledge.patterns
    .filter((p) => p.status === 'reviewed')
    .map(slimPattern)
    .sort((a, b) => a.id.localeCompare(b.id));

  // 7. 严格脱敏来源元数据（只收录被命题、格局、特征或动态层级实际引用到的视觉复核来源，或全部已核验元数据）
  const sources = Object.fromEntries(
    [...knowledge.sources.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, src]) => [id, sanitizeSource(src)]),
  );

  return {
    schema_version: 'ziwei-runtime-bundle/v1',
    book_titles: BOOK_TITLES,
    palace_aliases: palaceAliases,
    stars_ontology: starsOntology,
    feature_methods: featureMethods,
    shared_dimensions: {
      answer_slots: ANSWER_SLOTS,
      content_facets: CONTENT_FACETS,
    },
    templates,
    propositions,
    patterns,
    sources,
  };
}

export function writeZiweiRuntimeBundle(outputPath = DEFAULT_OUTPUT_PATH, options = {}) {
  const bundle = buildZiweiRuntimeBundle(options);
  const serialized = `${JSON.stringify(bundle)}\n`;
  // 最终防线：断言序列化文本中绝无摘录正文字段键
  for (const forbidden of FORBIDDEN_EXCERPT_KEYS) {
    if (serialized.includes(`"${forbidden}"`)) {
      throw new Error(`安全门禁拦截：生成的运行时知识包包含禁止字段 ${forbidden}`);
    }
  }
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, serialized, 'utf8');
  return { outputPath, bundle, bytes: Buffer.byteLength(serialized, 'utf8') };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { outputPath, bundle, bytes } = writeZiweiRuntimeBundle();
  process.stdout.write(
    `[build:ziwei-bundle] 已生成 ${path.relative(ROOT, outputPath)} `
    + `(${(bytes / 1024).toFixed(1)} KB, propositions=${bundle.propositions.length}, `
    + `patterns=${bundle.patterns.length}, sources=${Object.keys(bundle.sources).length})\n`,
  );
}
