'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { run: runZiweiCli } = require('./ziwei_cli.cjs');
const { run: runSkillCli } = require('./ziwei_skill_cli.cjs');
const { composeEvidenceReport, getKnowledge, validateReportOutput } = require('./ziwei_report_evidence.cjs');
const { deriveFeatureSet } = require('../lib/ziweiFeatureDeriver.cjs');
const { deriveDynamicFeatureSet } = require('../lib/ziweiDynamicFeatures.cjs');
const { evaluatePatterns, loadPatternKnowledge } = require('../lib/ziweiPatternEvaluator.cjs');
const { computeEffectiveStrength, synthesizeStaticAssessment } = require('../lib/ziweiStaticAssessment.cjs');
const { resolveActivations, synthesizeStateDelta } = require('../lib/ziweiDynamicAssessment.cjs');
const { validateEnvelope } = require('../lib/cliEnvelope.cjs');

const KNOWLEDGE_ROOT = path.join(__dirname, '..', 'knowledge', 'ziwei');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function buildSampleChart(birthDate = '1990-05-15 10:30:00', gender = '男', targetDatetime = '2026-07-01 12:00:00') {
  return runZiweiCli({
    mode: 'natal',
    profile_snapshot: {
      profile_id: 'fictional-unfreeze-case',
      gender,
      birth_date: birthDate,
      adjusted_birth_date: birthDate,
      solar_time_mode: 'clock',
      solar_time_adjustment_minutes: 0,
    },
    ...(targetDatetime ? { target_datetime: targetDatetime, options: { include_horoscope: true } } : {}),
  });
}

// ── 模块 B：四化十二宫庙照可执行修正项（保守口径）──────────────────────────

test('palace_branch 特征为 reviewed 盘面事实，覆盖全部 12 宫地支', () => {
  const chart = buildSampleChart();
  const featureSet = deriveFeatureSet(chart);
  assert.equal(featureSet.methods.palace_branch.status, 'reviewed');
  assert.equal(featureSet.methods.palace_branch.school, 'iztro-default');
  const branches = featureSet.features.filter((f) => f.feature === 'palace_branch');
  assert.equal(branches.length, 12);
  assert.equal(new Set(branches.map((f) => f.value.branch)).size, 12);
});

test('四化十二宫庙照保守口径：全覆盖 12 地支并端到端通过真实命盘校验', () => {
  const knowledge = getKnowledge(KNOWLEDGE_ROOT);
  const { evaluateModifiers } = require('../lib/ziweiFeatureConditions.cjs');
  const byId = new Map(knowledge.propositions.map((p) => [p.id, p]));

  function evalBranch(propId, branch) {
    const featureSet = {
      methods: { palace_branch: { id: 'method.feature.palace-branch.v1', status: 'reviewed' } },
      features: [{
        feature_id: `feat.natal.palace_branch.命宫`,
        feature: 'palace_branch',
        scope: 'natal',
        palace: '命宫',
        value: { branch },
      }],
    };
    return evaluateModifiers(byId.get(propId), featureSet, {
      sources: knowledge.sources,
      bindings: { matched_palace: '命宫' },
    }).applied.map((m) => `${m.modifier_id}:${m.effect}`);
  }

  // 化禄：丑卯辰戌亥 strengthen；子午申酉 weaken；寅巳未无修正
  for (const b of ['丑', '卯', '辰', '戌', '亥']) assert.deepEqual(evalBranch('interp.mutagen.lu.base.v1', b), ['mod.mutagen.lu.palace-dedi.v1:strengthen'], `禄@${b}`);
  for (const b of ['子', '午', '申', '酉']) assert.deepEqual(evalBranch('interp.mutagen.lu.base.v1', b), ['mod.mutagen.lu.palace-budedi.v1:weaken'], `禄@${b}`);
  for (const b of ['寅', '巳', '未']) assert.deepEqual(evalBranch('interp.mutagen.lu.base.v1', b), [], `禄@${b}`);

  // 化权：子丑卯辰申戌 strengthen；午酉亥 weaken；寅巳未无修正
  for (const b of ['子', '丑', '卯', '辰', '申', '戌']) assert.deepEqual(evalBranch('interp.mutagen.quan.base.v1', b), ['mod.mutagen.quan.palace-dedi.v1:strengthen'], `权@${b}`);
  for (const b of ['午', '酉', '亥']) assert.deepEqual(evalBranch('interp.mutagen.quan.base.v1', b), ['mod.mutagen.quan.palace-budedi.v1:weaken'], `权@${b}`);
  for (const b of ['寅', '巳', '未']) assert.deepEqual(evalBranch('interp.mutagen.quan.base.v1', b), [], `权@${b}`);

  // 化科：丑卯辰午申戌亥 strengthen；子酉 weaken；寅巳未无修正
  for (const b of ['丑', '卯', '辰', '午', '申', '戌', '亥']) assert.deepEqual(evalBranch('interp.mutagen.ke.base.v1', b), ['mod.mutagen.ke.palace-dedi.v1:strengthen'], `科@${b}`);
  for (const b of ['子', '酉']) assert.deepEqual(evalBranch('interp.mutagen.ke.base.v1', b), ['mod.mutagen.ke.palace-budedi.v1:weaken'], `科@${b}`);
  for (const b of ['寅', '巳', '未']) assert.deepEqual(evalBranch('interp.mutagen.ke.base.v1', b), [], `科@${b}`);

  // 化忌保守口径：丑寅巳戌亥 strengthen；辰未申 weaken；午（避凶）/子（忌不准）/卯酉（忌得地）全部跳过
  for (const b of ['丑', '寅', '巳', '戌', '亥']) assert.deepEqual(evalBranch('interp.mutagen.ji.base.v1', b), ['mod.mutagen.ji.palace-heavy.v1:strengthen'], `忌@${b}`);
  for (const b of ['辰', '未', '申']) assert.deepEqual(evalBranch('interp.mutagen.ji.base.v1', b), ['mod.mutagen.ji.palace-mild.v1:weaken'], `忌@${b}`);
  for (const b of ['午', '子', '卯', '酉']) assert.deepEqual(evalBranch('interp.mutagen.ji.base.v1', b), [], `忌@${b}应按保守口径跳过`);

  // 端到端：用真实未改动命盘跑 composeEvidenceReport，确认四化修正项在线上真实生效并通过 validateReportOutput
  const realChart = buildSampleChart('1998-07-26 18:29:00', '男', null);
  const report = composeEvidenceReport({ chart: realChart, topic: 'overall' });
  const mutagenApplied = report.conclusions
    .filter((c) => c.kind === 'mutagen')
    .flatMap((c) => c.applied_modifiers);
  assert.ok(mutagenApplied.length > 0, '真实命盘中应有四化庙照修正项命中');
  assert.equal(validateReportOutput(report, { chart: realChart }).valid, true);
});

// ── 模块 C：L2 格局识别引擎 ──────────────────────────────────────────────────

test('L2 格局包通过 Schema、视觉复核来源与安全短语校验', () => {
  const { patterns } = loadPatternKnowledge({ knowledgeRoot: KNOWLEDGE_ROOT });
  assert.ok(patterns.length >= 25);
  patterns.forEach((p) => {
    assert.equal(p.school, 'classical-reference');
    assert.equal(p.status, 'reviewed');
    assert.ok(p.evidence.requires.length > 0);
  });
});

test('L2 格局三态：formed / broken / formed_unverified_breaks 严格分离', () => {
  const base = buildSampleChart();
  const mingIdx = base.natal.palaces.findIndex((p) => p.palace_key === '命宫');
  const BRANCHES = ['寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥', '子', '丑'];

  function makeCleanChart(mingBranch) {
    const c = clone(base);
    const start = BRANCHES.indexOf(mingBranch);
    c.natal.palaces.forEach((p, idx) => {
      p.earthly_branch = BRANCHES[(start + (idx - mingIdx) + 12) % 12];
      p.major_stars = [];
      p.minor_stars = [];
      p.adjective_stars = [];
    });
    return c;
  }

  // 1) 极向离明格（紫微居午无煞）→ formed
  const cleanWu = makeCleanChart('午');
  cleanWu.natal.palaces[mingIdx].major_stars.push({ name: '紫微', type: 'major', brightness: '庙', mutagen: '' });
  const hits1 = evaluatePatterns(cleanWu, { topic: 'overall' });
  const jixiang1 = hits1.find((p) => p.pattern_id === 'pattern.jixiang-liming.v1');
  assert.ok(jixiang1);
  assert.equal(jixiang1.status, 'formed');
  assert.deepEqual(jixiang1.broken_by_paths, []);

  // 2) 极向离明格三方见擎羊 → broken 且带 broken_by_paths
  const brokenWu = clone(cleanWu);
  brokenWu.natal.palaces[(mingIdx + 4) % 12].minor_stars.push({ name: '擎羊', type: 'tough', brightness: '陷', mutagen: '' });
  const hits2 = evaluatePatterns(brokenWu, { topic: 'overall' });
  const jixiang2 = hits2.find((p) => p.pattern_id === 'pattern.jixiang-liming.v1');
  assert.ok(jixiang2);
  assert.equal(jixiang2.status, 'broken');
  assert.ok(jixiang2.broken_by_paths.length > 0);

  // 3) 君臣庆会格（无原书破格条件）→ formed_unverified_breaks
  const junchen = clone(cleanWu);
  junchen.natal.palaces[mingIdx].minor_stars.push(
    { name: '左辅', type: 'soft', brightness: '', mutagen: '' },
    { name: '右弼', type: 'soft', brightness: '', mutagen: '' },
  );
  const hits3 = evaluatePatterns(junchen, { topic: 'career' });
  const jc = hits3.find((p) => p.pattern_id === 'pattern.junchen-qinghui.v1');
  assert.ok(jc);
  assert.equal(jc.status, 'formed_unverified_breaks');

  // 4) 压力结构：两重华盖（命宫禄存 + 地劫）→ category=pressure
  const huagai = makeCleanChart('子');
  huagai.natal.palaces[mingIdx].minor_stars.push(
    { name: '禄存', type: 'lucun', brightness: '', mutagen: '' },
    { name: '地劫', type: 'tough', brightness: '', mutagen: '' },
  );
  const hits4 = evaluatePatterns(huagai, { topic: 'wealth' });
  const hg = hits4.find((p) => p.pattern_id === 'pattern.liangchong-huagai.v1');
  assert.ok(hg);
  assert.equal(hg.category, 'pressure');
  assert.equal(hg.status, 'formed_unverified_breaks');
});

test('L2 格局静动态隔离：流年报告（annual_overview）不混入本命格局', () => {
  const chart = buildSampleChart();
  const annual = composeEvidenceReport({ chart, topic: 'overall', report_preset: 'annual_overview' });
  assert.deepEqual(annual.patterns, []);
  assert.equal(annual.static_assessment.coverage.pattern_count, 0);
});

test('L2 格局加载器拒绝含禁止短语或缺少 breaks 证据的规则', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ziwei-pattern-gate-'));
  fs.cpSync(KNOWLEDGE_ROOT, root, { recursive: true });
  const patternPath = path.join(root, 'rules', 'pattern', 'classical-patterns.yaml');
  const doc = JSON.parse(fs.readFileSync(patternPath, 'utf8'));

  const badSafety = clone(doc);
  badSafety.patterns[0].summary = '此格注定必然发财。';
  fs.writeFileSync(patternPath, JSON.stringify(badSafety));
  assert.throws(
    () => loadPatternKnowledge({ knowledgeRoot: root }),
    (err) => err.code === 'PATTERN_SAFETY_BLOCKED',
  );

  const badBreakEvidence = clone(doc);
  badBreakEvidence.patterns[0].breaks = { any: [{ op: 'palace_has_stars', palace: '$anchor', scope: 'self', stars: ['地空'], match: 'any' }] };
  badBreakEvidence.patterns[0].evidence.breaks = [];
  fs.writeFileSync(patternPath, JSON.stringify(badBreakEvidence));
  assert.throws(
    () => loadPatternKnowledge({ knowledgeRoot: root }),
    (err) => err.code === 'PATTERN_EVIDENCE_MISSING',
  );
  fs.rmSync(root, { recursive: true, force: true });
});

// ── 模块 D：L4 主题合成 + L5 运限激活与状态差分 ──────────────────────────────

test('L4 强度推演规则：无打分，仅按修正项方向微调一档并受限于 [weak, strong]', () => {
  assert.equal(computeEffectiveStrength('medium', []), 'medium');
  assert.equal(computeEffectiveStrength('medium', [{ effect: 'strengthen' }]), 'strong');
  assert.equal(computeEffectiveStrength('strong', [{ effect: 'strengthen' }]), 'strong');
  assert.equal(computeEffectiveStrength('medium', [{ effect: 'weaken' }]), 'weak');
  assert.equal(computeEffectiveStrength('weak', [{ effect: 'weaken' }]), 'weak');
  assert.equal(computeEffectiveStrength('medium', [{ effect: 'strengthen' }, { effect: 'weaken' }]), 'medium');
  assert.equal(computeEffectiveStrength('strong', [{ effect: 'negate' }]), 'weak');
});

test('L4 主题合成门禁：辅助流派与格局不任 dominant，正反冲突原样保留', () => {
  const template = getKnowledge(KNOWLEDGE_ROOT).templates.get('career:standard');
  const assessment = synthesizeStaticAssessment({
    topic: 'career',
    template,
    conclusions: [
      {
        proposition_id: 'interp.star.ziwei.base.v1',
        kind: 'star',
        palace: '官禄宫',
        school: 'sanhe-core',
        context_role: 'overall_context',
        applied_modifiers: [],
        dimensions: [{ slot: 'subject_state', polarity: 'neutral' }],
        evidence_ids: ['source.mingli-tianji.p51.ziwei'],
      },
      {
        proposition_id: 'interp.mutagen.lu.base.v1',
        kind: 'mutagen',
        palace: '官禄宫',
        school: 'feixing-aux',
        context_role: 'overall_context',
        applied_modifiers: [{ modifier_id: 'mod.mutagen.lu.palace-dedi.v1', effect: 'strengthen' }],
        dimensions: [{ slot: 'support', polarity: 'positive' }],
        evidence_ids: ['source.feixing-ziwei.p249.mutagen-context'],
      },
      {
        proposition_id: 'interp.mutagen.ji.base.v1',
        kind: 'mutagen',
        palace: '官禄宫',
        school: 'feixing-aux',
        context_role: 'overall_context',
        applied_modifiers: [],
        dimensions: [{ slot: 'support', polarity: 'negative' }],
        evidence_ids: ['source.feixing-ziwei.p249.mutagen-context'],
      },
    ],
    patterns: [
      {
        pattern_id: 'pattern.jixiang-liming.v1',
        name: '极向离明格',
        category: 'auspicious',
        school: 'classical-reference',
        status: 'broken',
        anchor_palace: '命宫',
        evidence_ids: ['source.feixing-ziwei.p269.patterns-f'],
      },
      {
        pattern_id: 'pattern.sanqi-jiahui.v1',
        name: '三奇加会格',
        category: 'auspicious',
        school: 'classical-reference',
        status: 'formed_unverified_breaks',
        anchor_palace: '命宫',
        evidence_ids: ['source.feixing-ziwei.p264.patterns-a'],
      },
    ],
    dimensionCoverage: { facets: [], uncovered_facets: [], draft_annotation_count: 0 },
  });

  const subjectSlot = assessment.slots.find((s) => s.slot === 'subject_state');
  assert.equal(subjectSlot.dominant.id, 'interp.star.ziwei.base.v1');

  const supportSlot = assessment.slots.find((s) => s.slot === 'support');
  // feixing-aux 与 classical-reference 绝不担任 dominant
  assert.equal(supportSlot.dominant, null);
  assert.equal(supportSlot.strength, 'strong'); // 化禄经 strengthen 升至 strong
  // 破格的极向离明格不进入 supporting；未破格的三奇加会格进入 supporting
  assert.ok(!supportSlot.supporting.some((i) => i.id === 'pattern.jixiang-liming.v1'));
  assert.ok(supportSlot.supporting.some((i) => i.id === 'pattern.sanqi-jiahui.v1'));
  // 正反并存时必须保留 unresolved 冲突
  assert.equal(supportSlot.conflicts.length, 1);
  assert.equal(supportSlot.conflicts[0].resolution_status, 'unresolved');
  assert.equal(assessment.coverage.status, 'conflicted');
});

test('L5 Stage 8–9：运限激活识别 6 类许可连接，无动态命题时状态严格为 insufficient_evidence', () => {
  const chart = buildSampleChart();
  const knowledge = getKnowledge(KNOWLEDGE_ROOT);
  const template = knowledge.templates.get('career:standard');
  const dynamic = deriveDynamicFeatureSet(chart);
  const topicReport = composeEvidenceReport({ chart, topic: 'career' });
  const annualReport = composeEvidenceReport({ chart, topic: 'overall', report_preset: 'annual_overview' });

  const activations = resolveActivations({
    chart,
    topic: 'career',
    year: 2026,
    template,
    dynamicFeatureSet: dynamic,
    palaceAliases: knowledge.palaceAliases,
  });
  const allowedRelations = new Set(['same_palace', 'opposite', 'trine', 'adjacent', 'mutagen_hits', 'repeated_focus']);
  assert.equal(activations.schema_version, 'ziwei-activation-set/v1');
  assert.equal(activations.period_hierarchy.decadal_over_yearly, true);
  assert.ok(activations.activations.length > 0);
  activations.activations.forEach((a) => {
    assert.ok(allowedRelations.has(a.relation), `非法连接类型：${a.relation}`);
    assert.ok(a.evidence_ids.length > 0);
  });

  const delta = synthesizeStateDelta({
    topic: 'career',
    year: 2026,
    staticAssessment: topicReport.static_assessment,
    activationSet: activations,
    annualReport,
  });
  assert.equal(delta.schema_version, 'ziwei-state-delta-set/v1');
  assert.equal(delta.deltas[0].change, 'insufficient_evidence');
  assert.ok(delta.deltas[0].limitations.includes('ZIWEI_NO_REVIEWED_DYNAMIC_PROPOSITION'));
  assert.ok(delta.deltas[0].activated_palaces.length > 0);

  // 无激活时返回 unchanged
  const emptyDelta = synthesizeStateDelta({
    topic: 'career',
    year: 2026,
    staticAssessment: topicReport.static_assessment,
    activationSet: { ...activations, activations: [] },
    annualReport,
  });
  assert.equal(emptyDelta.deltas[0].change, 'unchanged');
});

test('ziwei_skill_cli 端到端：输出含 patterns / static_assessment / period_assessments，通过信封校验且不泄露摘录正文', () => {
  const env = runSkillCli({
    birth: { date: '1990-05-15', time: '10:30', gender: '男' },
    mode: 'evidence',
    topic: 'career',
    time_scope: { type: 'cross_period', start_year: 2026, end_year: 2027 },
  });
  assert.equal(env.ok, true);
  assert.equal(validateEnvelope(env).valid, true);
  assert.ok(Array.isArray(env.judgments.topic_report.patterns));
  assert.equal(env.judgments.topic_report.static_assessment.schema_version, 'ziwei-static-assessment/v1');
  assert.equal(env.judgments.period_assessments.length, 2);
  assert.equal(env.judgments.period_assessments[0].state_delta.deltas[0].change, 'insufficient_evidence');
  assert.equal(validateReportOutput(env.judgments.topic_report, { chart: buildSampleChart('1990-05-15 10:30:00', '男', null) }).valid, true);
  // 证据中应包含四化修正项或运限层级来源，且不含正文字段
  assert.ok(env.evidence.some((e) => e.rule_id === 'rule.period.hierarchy.v1'));
  const dump = JSON.stringify(env);
  assert.ok(!/ocr_text|corrected_text|correction_notes/.test(dump));
});
