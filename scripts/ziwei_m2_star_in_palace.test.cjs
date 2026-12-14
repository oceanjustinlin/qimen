'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { run: runZiweiCli } = require('./ziwei_cli.cjs');
const {
  clearKnowledgeCache,
  composeEvidenceReport,
  validateReportOutput,
} = require('./ziwei_report_evidence.cjs');

const KNOWLEDGE_ROOT = path.join(__dirname, '..', 'knowledge', 'ziwei');

function buildChart(birthDate = '1990-05-15 10:30:00', gender = '男') {
  return runZiweiCli({
    mode: 'natal',
    profile_snapshot: {
      profile_id: 'fictional-m2-case',
      gender,
      birth_date: birthDate,
      adjusted_birth_date: birthDate,
      solar_time_mode: 'clock',
      solar_time_adjustment_minutes: 0,
    },
  });
}

function makeTempKnowledge(setup) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ziwei-m2-'));
  fs.cpSync(KNOWLEDGE_ROOT, root, { recursive: true });
  const sipDir = path.join(root, 'interpretations', 'star-in-palace');
  if (fs.existsSync(sipDir)) {
    for (const file of fs.readdirSync(sipDir)) {
      if (file.endsWith('.yaml') || file.endsWith('.yml')) {
        fs.unlinkSync(path.join(sipDir, file));
      }
    }
  }
  setup(root);
  return root;
}

function writeStarInPalaceFile(root, filename, propositions) {
  const dir = path.join(root, 'interpretations', 'star-in-palace');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, filename),
    JSON.stringify({ schema_version: 'ziwei-interpretations/v2', propositions }, null, 2),
  );
}

test('M2：自动加载 star-in-palace/*.yaml，区分同星不同宫，并在 L4 覆盖泛化命题（demoted_by）与点亮细分 facet', () => {
  // 1990-05-15 10:30 男：官禄宫有贪狼，夫妻宫有武曲
  const chart = buildChart('1990-05-15 10:30:00', '男');
  const root = makeTempKnowledge((r) => {
    writeStarInPalaceFile(r, 'guanlu.yaml', [
      {
        id: 'interp.star-in-palace.tanlang.guanlu.v1',
        title: '贪狼入官禄宫的拓展与多元尝试倾向',
        school: 'sanhe-core',
        scope: 'natal',
        status: 'reviewed',
        topics: ['career'],
        subject: { palace: '官禄宫', stars: ['贪狼'] },
        conditions: {
          all: [{ feature: 'palace_has_star', palace: '官禄宫', star: '贪狼' }],
        },
        claim: {
          tendency: '事业上更倾向借助社交、跨界整合与多元尝试开拓空间，宜注意聚焦核心主线。',
          strength: 'medium',
        },
        modifier_notes: {
          strengthen: ['庙旺并见吉化时更利业务拓展'],
          weaken: ['煞忌集中时易分散精力'],
        },
        modifiers: [],
        facet_annotations: [
          {
            slot: 'subject_state',
            category: 'career_business',
            subcategory: 'career_direction',
            facet: 'work_style',
            polarity: 'neutral',
            review_status: 'reviewed',
          },
        ],
        language_policy: { deterministic: false, forbidden_phrases: ['必然大富'] },
        evidence: ['source.mingli-tianji.p192.tanlang'],
        confidence: 'medium',
        risk: 'low',
      },
      // 同星落在夫妻宫的命题（本盘贪狼在官禄不在夫妻 → 绝不应命中）
      {
        id: 'interp.star-in-palace.tanlang.fuqi.v1',
        title: '贪狼入夫妻宫的互动观察',
        school: 'sanhe-core',
        scope: 'natal',
        status: 'reviewed',
        topics: ['relationship'],
        subject: { palace: '夫妻宫', stars: ['贪狼'] },
        conditions: {
          all: [{ feature: 'palace_has_star', palace: '夫妻宫', star: '贪狼' }],
        },
        claim: {
          tendency: '关系中更看重活力、新鲜感与社交互动。',
          strength: 'medium',
        },
        modifier_notes: {
          strengthen: ['吉曜会照时互动生动'],
          weaken: ['煞忌集中时宜加强沟通边界'],
        },
        modifiers: [],
        facet_annotations: [
          {
            slot: 'subject_state',
            category: 'relationship',
            subcategory: 'marriage_pattern',
            facet: 'interaction_style',
            polarity: 'neutral',
            review_status: 'reviewed',
          },
        ],
        language_policy: { deterministic: false, forbidden_phrases: ['必然婚变'] },
        evidence: ['source.mingli-tianji.p192.tanlang'],
        confidence: 'medium',
        risk: 'low',
      },
    ]);
  });

  try {
    const career = composeEvidenceReport({ chart, topic: 'career', knowledgeRoot: root });
    const relationship = composeEvidenceReport({ chart, topic: 'relationship', knowledgeRoot: root });

    // 1) 同星不同宫精确命中与排除
    const specific = career.conclusions.find((c) => c.proposition_id === 'interp.star-in-palace.tanlang.guanlu.v1');
    assert.ok(specific, '官禄宫贪狼应命中具体星入宫命题');
    assert.equal(specific.kind, 'star_in_palace');
    assert.equal(specific.context_role, 'exact_topic');
    assert.equal(specific.palace, '官禄宫');
    assert.equal(
      relationship.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.tanlang.fuqi.v1'),
      false,
      '贪狼不在夫妻宫时不得命中夫妻宫命题',
    );

    // 2) 排序：star_in_palace 必须排在同宫位泛化单星命题之前
    const specificIdx = career.conclusions.findIndex((c) => c.proposition_id === 'interp.star-in-palace.tanlang.guanlu.v1');
    const genericIdx = career.conclusions.findIndex((c) => c.proposition_id === 'interp.star.tanlang.base.v1');
    assert.ok(specificIdx >= 0 && genericIdx > specificIdx);

    // 3) L4 合成：具体命题成为 dominant，同星泛化命题不删除但降级为 supporting 并标注 demoted_by
    const subjectSlot = career.static_assessment.slots.find((s) => s.slot === 'subject_state');
    assert.equal(subjectSlot.dominant.id, 'interp.star-in-palace.tanlang.guanlu.v1');
    assert.equal(subjectSlot.dominant.kind, 'star_in_palace');
    const demotedGeneric = subjectSlot.supporting.find((s) => s.id === 'interp.star.tanlang.base.v1');
    assert.ok(demotedGeneric, '泛化命题不应被删除，应保留在 supporting 便于追溯');
    assert.equal(demotedGeneric.demoted_by, 'interp.star-in-palace.tanlang.guanlu.v1');

    // 4) 细分内容维度 facets[] 与 dimension_coverage 点亮
    assert.equal(career.static_assessment.coverage.star_in_palace_count, 1);
    assert.equal(career.static_assessment.coverage.facets_covered, 1);
    assert.ok(!career.dimension_coverage.uncovered_facets.includes('career_direction.work_style'));
    const workStyleFacet = career.static_assessment.facets.find(
      (f) => f.subcategory === 'career_direction' && f.facet === 'work_style',
    );
    assert.ok(workStyleFacet);
    assert.equal(workStyleFacet.dominant.id, 'interp.star-in-palace.tanlang.guanlu.v1');

    // 5) 报告输出校验完全通过
    assert.equal(validateReportOutput(career, { chart, knowledgeRoot: root }).valid, true);
  } finally {
    clearKnowledgeCache();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('M2 门禁：star-in-palace 缺少宫位条件约束或状态未达 reviewed 时严格拦截', () => {
  const chart = buildChart('1990-05-15 10:30:00', '男');

  // 1) conditions 缺少 palace 约束 → 加载期直接拒绝
  const missingPalaceCond = makeTempKnowledge((r) => {
    writeStarInPalaceFile(r, 'bad.yaml', [
      {
        id: 'interp.star-in-palace.bad.v1',
        title: '缺宫位约束的非法命题',
        school: 'sanhe-core',
        scope: 'natal',
        status: 'reviewed',
        topics: ['career'],
        subject: { palace: '官禄宫', stars: ['贪狼'] },
        conditions: { all: [{ feature: 'palace_has_star', star: '贪狼' }] },
        claim: { tendency: '测试。', strength: 'medium' },
        modifier_notes: { strengthen: ['a'], weaken: ['b'] },
        modifiers: [],
        language_policy: { deterministic: false, forbidden_phrases: [] },
        evidence: ['source.mingli-tianji.p192.tanlang'],
        confidence: 'medium',
        risk: 'low',
      },
    ]);
  });

  try {
    assert.throws(
      () => composeEvidenceReport({ chart, topic: 'career', knowledgeRoot: missingPalaceCond }),
      (err) => err.code === 'REPORT_PROPOSITION_INVALID' && /palace_has_star/.test(err.message),
    );
  } finally {
    clearKnowledgeCache();
    fs.rmSync(missingPalaceCond, { recursive: true, force: true });
  }

  // 2) status 为 draft_ocr / extracted → 允许加载但不进入线上报告
  const draftOnly = makeTempKnowledge((r) => {
    writeStarInPalaceFile(r, 'draft-guanlu.yaml', [
      {
        id: 'interp.star-in-palace.tanlang.guanlu.draft.v1',
        title: '未审核草稿命题',
        school: 'sanhe-core',
        scope: 'natal',
        status: 'extracted',
        topics: ['career'],
        subject: { palace: '官禄宫', stars: ['贪狼'] },
        conditions: { all: [{ feature: 'palace_has_star', palace: '官禄宫', star: '贪狼' }] },
        claim: { tendency: '未审核草稿。', strength: 'medium' },
        modifier_notes: { strengthen: ['a'], weaken: ['b'] },
        modifiers: [],
        language_policy: { deterministic: false, forbidden_phrases: [] },
        evidence: ['source.mingli-tianji.p192.tanlang'],
        confidence: 'medium',
        risk: 'low',
      },
    ]);
  });

  try {
    const career = composeEvidenceReport({ chart, topic: 'career', knowledgeRoot: draftOnly });
    assert.equal(
      career.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.tanlang.guanlu.draft.v1'),
      false,
    );
    assert.equal(career.static_assessment.coverage.star_in_palace_count, 0);
  } finally {
    clearKnowledgeCache();
    fs.rmSync(draftOnly, { recursive: true, force: true });
  }
});

test('M2+M3 全量真库端到端（14 主星 × 12 宫 = 168 条）：四主题命中、田宅子女接入、可执行修正项驱动 L4 强度变化', () => {
  // 1990-05-15 10:30 男：命宫破军、官禄贪狼、财帛七杀（羊陀夹）、夫妻武曲、子女天同、田宅太阴、迁移廉贞天相、福德紫微天府
  const chart = buildChart('1990-05-15 10:30:00', '男');
  const career = composeEvidenceReport({ chart, topic: 'career', knowledgeRoot: KNOWLEDGE_ROOT });
  const wealth = composeEvidenceReport({ chart, topic: 'wealth', knowledgeRoot: KNOWLEDGE_ROOT });
  const relationship = composeEvidenceReport({ chart, topic: 'relationship', knowledgeRoot: KNOWLEDGE_ROOT });
  const overall = composeEvidenceReport({ chart, topic: 'overall', knowledgeRoot: KNOWLEDGE_ROOT });

  // 1) 事业：贪狼入官禄（庙旺 + 禄存 vs 三方煞 → L4 target_state 升至 strong）
  const tanlangGuanlu = career.conclusions.find((c) => c.proposition_id === 'interp.star-in-palace.tanlang.guanlu.v1');
  assert.ok(tanlangGuanlu);
  assert.equal(tanlangGuanlu.kind, 'star_in_palace');
  assert.equal(tanlangGuanlu.context_role, 'exact_topic');
  assert.ok(tanlangGuanlu.applied_modifiers.some((m) => m.modifier_id === 'mod.tanlang.guanlu.bright-miaowang'));
  assert.ok(tanlangGuanlu.applied_modifiers.some((m) => m.modifier_id === 'mod.tanlang.guanlu.sanfang-auspicious'));
  assert.equal(career.static_assessment.slots.find((s) => s.slot === 'target_state').strength, 'strong');
  assert.equal(career.static_assessment.slots.find((s) => s.slot === 'environment').strength, 'weak');
  assert.ok(career.static_assessment.coverage.facets_covered >= 3);

  // 2) 财运：七杀入财帛（触发羊陀夹宫 jia-malefic！）+ 新增田宅宫太阴
  const qishaCaibo = wealth.conclusions.find((c) => c.proposition_id === 'interp.star-in-palace.qisha.caibo.v1');
  assert.ok(qishaCaibo);
  assert.ok(qishaCaibo.applied_modifiers.some((m) => m.modifier_id === 'mod.qisha.caibo.jia-malefic'));
  assert.ok(wealth.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.taiyin.tianzhai.v1'));
  assert.ok(wealth.static_assessment.coverage.facets_covered >= 2);

  // 3) 关系：武曲入夫妻 + 降级泛化 + 新增子女宫天同
  const wuquFuqi = relationship.conclusions.find((c) => c.proposition_id === 'interp.star-in-palace.wuqu.fuqi.v1');
  assert.ok(wuquFuqi);
  assert.ok(relationship.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.tiantong.zinv.v1'));
  const subjectSlot = relationship.static_assessment.slots.find((s) => s.slot === 'subject_state');
  const demotedWuqu = subjectSlot.supporting.find((s) => s.id === 'interp.star.wuqu.base.v1');
  assert.ok(demotedWuqu, '同星泛化命题应保留于 supporting');
  assert.equal(demotedWuqu.demoted_by, 'interp.star-in-palace.wuqu.fuqi.v1');
  assert.ok(relationship.static_assessment.coverage.facets_covered >= 3);

  // 4) 整体：命宫破军（升至 strong）+ 福德紫微天府 + 迁移廉贞天相
  assert.ok(overall.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.pojun.ming.v1'));
  assert.equal(overall.static_assessment.slots.find((s) => s.slot === 'subject_state').strength, 'strong');
  assert.ok(overall.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.tianfu.fude.v1'));
  assert.ok(overall.conclusions.some((c) => c.proposition_id === 'interp.star-in-palace.tianxiang.qianyi.v1'));

  for (const report of [overall, career, wealth, relationship]) {
    assert.equal(validateReportOutput(report, { chart, knowledgeRoot: KNOWLEDGE_ROOT }).valid, true);
  }
});

