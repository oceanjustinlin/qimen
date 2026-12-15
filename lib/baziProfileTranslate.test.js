'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./baziProfileTranslate.js');

const profile = {
  llm_yuanju_core: '原局庚金生于申月，建禄格身强。',
  calibrated_current_dayun: null,
  bazi_detail: {
    strength_detail: { user_sections: [{ title: '得令', text: '月令申以庚为主气。' }] },
    pattern_analysis: { traits: { personality: ['有独立意识。'] } },
    translations: { 'en-US': { map: { '旧句子。': 'Old.' } } },
  },
};

test('只接受档案里真实存在的中文句子，去重、跳过已有译文与非中文', () => {
  const picked = T.selectTextsToTranslate(
    ['原局庚金生于申月，建禄格身强。', '原局庚金生于申月，建禄格身强。', '随便一句不在档案里。', 'English only', '月令申以庚为主气。', '有独立意识。'],
    profile,
    { '有独立意识。': 'Independent.' },
  );
  assert.deepEqual(picked, ['原局庚金生于申月，建禄格身强。', '月令申以庚为主气。']);
});

test('不把已有译文表里的内容当作档案原文', () => {
  assert.equal(T.collectProfileStrings(profile).has('旧句子。'), false);
});

test('解析结果：条数不符整批不收；仍是中文的单条不收', () => {
  const texts = ['甲。', '乙。'];
  assert.deepEqual(T.parseTranslateResult({ t: ['A.'] }, texts), {});
  assert.deepEqual(T.parseTranslateResult({ t: ['A.', '还是中文没有翻译过来的一句话'] }, texts), { '甲。': 'A.' });
});

test('prompt 带术语表并要求等长 JSON 数组', () => {
  const prompt = T.buildTranslatePrompt(['甲。'], 'Glossary (g2)');
  assert.match(prompt.system, /Glossary \(g2\)/);
  assert.match(prompt.system, /exactly one string per input item/);
  assert.deepEqual(JSON.parse(prompt.user), { items: ['甲。'] });
});

test('写回译文不改其他语言，也不改其他字段', () => {
  const next = T.withTranslations(profile.bazi_detail, 'en-US', { a: 'b' }, 'g2');
  assert.deepEqual(next.translations['en-US'], { g: 'g2', map: { a: 'b' } });
  assert.equal(next.strength_detail, profile.bazi_detail.strength_detail);
  assert.equal(profile.bazi_detail.translations['en-US'].map['旧句子。'], 'Old.');
});
