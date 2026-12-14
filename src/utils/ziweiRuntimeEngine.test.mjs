import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { astro } from 'iztro';
import {
  buildZiweiRuntimeBundle,
  DEFAULT_OUTPUT_PATH,
} from '../../scripts/build_ziwei_runtime_bundle.mjs';
import { buildZiweiInput, createZiweiAstrolabe } from './ziweiChart.mjs';
import {
  astrolabeToCliChart,
  deriveNatalFeatureSet,
  evaluateDynamicRadar,
  evaluatePalaceInsights,
  evaluateTopicReport,
  loadZiweiKnowledgeBundle,
} from './ziweiRuntimeEngine.mjs';

const require = createRequire(import.meta.url);
const ziweiCli = require('../../scripts/ziwei_cli.cjs');
const { composeEvidenceReport, getKnowledge } = require('../../scripts/ziwei_report_evidence.cjs');
const { deriveFeatureSet } = require('../../lib/ziweiFeatureDeriver.cjs');
const { deriveDynamicFeatureSet: deriveDynamicNode } = require('../../lib/ziweiDynamicFeatures.cjs');
const { resolveActivations, synthesizeStateDelta } = require('../../lib/ziweiDynamicAssessment.cjs');

const TOPICS = ['overall', 'career', 'wealth', 'relationship'];
const SAMPLE_PROFILES = [
  { label: '1990-05-15 男（全宫含夹宫）', birth_date: '1990-05-15 10:30:00', gender: '男', target: '2028-07-01', year: 2028 },
  { label: '1995-08-20 女（含空宫测试）', birth_date: '1995-08-20 06:15:00', gender: '女', target: '2026-07-01', year: 2026 },
  { label: '1986-12-03 男（晚子时）', birth_date: '1986-12-03 23:20:00', gender: '男', target: '2027-07-01', year: 2027 },
];

test('脱敏知识包与知识库同步且零原书摘录正文泄露', async () => {
  const rawText = readFileSync(DEFAULT_OUTPUT_PATH, 'utf8');
  for (const forbidden of ['"ocr_text"', '"corrected_text"', '"correction_notes"']) {
    assert.equal(rawText.includes(forbidden), false, `知识包不应包含 ${forbidden}`);
  }
  const diskBundle = JSON.parse(rawText);
  const freshBundle = buildZiweiRuntimeBundle();
  assert.deepEqual(diskBundle, freshBundle, 'src/generated/ziweiKnowledgeBundle.json 需与 knowledge/ziwei 保持同步（运行 npm run build:ziwei-bundle）');

  const loaded = await loadZiweiKnowledgeBundle();
  assert.equal(loaded.schema_version, 'ziwei-runtime-bundle/v1');
  assert.ok(loaded.propositions.length >= 190);
  assert.equal(loaded.patterns.length, 28);
});

for (const sample of SAMPLE_PROFILES) {
  test(`浏览器 ESM 引擎与 Node CLI 全链路 100% 一致：${sample.label}`, async () => {
    const bundle = await loadZiweiKnowledgeBundle();
    const knowledge = getKnowledge();

    // 前端排盘路径
    const frontInput = buildZiweiInput(sample);
    const astrolabe = createZiweiAstrolabe(astro, frontInput);
    const horoscope = astrolabe.horoscope(sample.target, 6);
    const frontChart = astrolabeToCliChart(astrolabe, horoscope, sample.target);

    // Node CLI 排盘路径
    const nodeChart = ziweiCli.run({
      profile_snapshot: { birth_date: sample.birth_date, gender: sample.gender },
      target_datetime: sample.target,
      options: { include_horoscope: true },
    });

    // 1. L1 派生特征完全一致（去除 engine.library_version 差异）
    const frontFeats = deriveNatalFeatureSet(frontChart, bundle);
    const nodeFeats = deriveFeatureSet(nodeChart, { knowledge: knowledge.featureKnowledge });
    assert.deepEqual(frontFeats.features, nodeFeats.features);
    assert.deepEqual(frontFeats.methods, nodeFeats.methods);

    // 2. 四主题 L2 格局 + M3 修正 + L4 静态评估完全一致
    for (const topic of TOPICS) {
      const frontReport = evaluateTopicReport(frontChart, topic, bundle);
      const nodeReport = composeEvidenceReport({ chart: nodeChart, topic });

      assert.deepEqual(frontReport.conclusions, nodeReport.conclusions, `${topic} conclusions 应一致`);
      assert.deepEqual(frontReport.patterns, nodeReport.patterns, `${topic} patterns 应一致`);
      assert.deepEqual(frontReport.static_assessment, nodeReport.static_assessment, `${topic} static_assessment 应一致`);
      assert.deepEqual(frontReport.dimension_coverage, nodeReport.dimension_coverage, `${topic} dimension_coverage 应一致`);

      // 3. L5 动态激活与状态差分完全一致
      const frontRadar = evaluateDynamicRadar(frontChart, topic, sample.year, bundle, {
        staticAssessment: frontReport.static_assessment,
      });
      const nodeDynFeats = deriveDynamicNode(nodeChart, { knowledge: knowledge.featureKnowledge });
      const tpl = knowledge.templates.get(`${topic}:standard`);
      const nodeActivations = resolveActivations({
        chart: nodeChart,
        topic,
        year: sample.year,
        template: tpl,
        dynamicFeatureSet: nodeDynFeats,
        palaceAliases: knowledge.palaceAliases,
      });
      const nodeDelta = synthesizeStateDelta({
        topic,
        year: sample.year,
        staticAssessment: nodeReport.static_assessment,
        activationSet: nodeActivations,
      });

      assert.deepEqual(frontRadar.dynamic_features.features, nodeDynFeats.features, `${topic} dynamic features 应一致`);
      assert.deepEqual(frontRadar.activation_set, nodeActivations, `${topic} activation_set 应一致`);
      assert.deepEqual(frontRadar.state_delta, nodeDelta, `${topic} state_delta 应一致`);
    }
  });
}

test('模块 A 宫位即时解读：羊陀夹制高亮、疾厄宫提醒、空宫借对宫', async () => {
  const bundle = await loadZiweiKnowledgeBundle();

  // 1990-05-15 男：财帛宫七杀被羊陀夹、疾厄宫有医疗边界标记
  const input1 = buildZiweiInput(SAMPLE_PROFILES[0]);
  const chart1 = astrolabeToCliChart(createZiweiAstrolabe(astro, input1));
  const insights1 = evaluatePalaceInsights(chart1, bundle);

  const caibo = insights1.byPalace['财帛宫'];
  assert.ok(caibo);
  assert.equal(caibo.is_empty, false);
  assert.equal(caibo.hits.length, 1);
  const jiaMod = caibo.hits[0].applied_modifiers.find((m) => m.suffix === 'jia-malefic');
  assert.ok(jiaMod, '财帛宫应命中 jia-malefic');
  assert.deepEqual(
    jiaMod.highlight_palace_indexes.sort((a, b) => a - b),
    [caibo.jia.before_index, caibo.jia.after_index].sort((a, b) => a - b),
  );
  assert.equal(insights1.byPalace['疾厄宫'].is_health_palace, true);

  // 1995-08-20 女：验证存在空宫时 borrow 字段完整
  const input2 = buildZiweiInput(SAMPLE_PROFILES[1]);
  const chart2 = astrolabeToCliChart(createZiweiAstrolabe(astro, input2));
  const insights2 = evaluatePalaceInsights(chart2, bundle);
  const emptyPalaces = insights2.byIndex.filter((p) => p.is_empty);
  assert.ok(emptyPalaces.length > 0, '该测试命盘应包含空宫');
  emptyPalaces.forEach((ep) => {
    assert.ok(ep.borrow && ep.borrow.borrowed_from);
    assert.ok(Number.isInteger(ep.borrow.opposite_index));
  });
});
