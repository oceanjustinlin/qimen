'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUserBlocks, userBlocksInputFromDetail } = require('./baziUserBlocks.js');

const EN = { '比肩': 'Friend', '劫财': 'Rob Wealth', '正官': 'Direct Officer', '正财': 'Direct Wealth', '金': 'Metal', '身强': 'Strong Day Master', '建禄格': 'Thriving Structure', '丁': 'Ding', '食神': 'Eating God' };
const name = (zh) => EN[zh];

const detail = {
  five_shens: { yong: '正官', yong_confidence: 'HIGH', xi: ['正财'], ji: ['劫财'], chou: ['比肩'] },
  strong_weak: '身强',
  geju: '建禄格',
  geju_info: { shunNi: '逆用', xianShenTypical: '官星、财星、食神' },
  tiaohou_detail: { primary_gods: [{ gan: '丁' }] },
  ri_zhu: '庚申',
};

test('从存库字段现拼简体：标点与忌神五行都正确', () => {
  const zh = buildUserBlocks(userBlocksInputFromDetail(detail));
  assert.equal(zh.xi_ji_text, '喜财星相辅；忌劫财，比肩助忌为仇，尤须防范');
  assert.match(zh.avoid_text, /走金地/);
  assert.equal(zh.yong_shen_text, '调候首取丁，日主身强需泄克，建禄格（逆用）以官星、财星、食神为用，综合取官星为命局用神。');
});

test('英文：不含汉字，术语走传入的译名', () => {
  const en = buildUserBlocks(userBlocksInputFromDetail(detail), { locale: 'en-US', name });
  for (const value of Object.values(en)) assert.doesNotMatch(value, /[㐀-鿿]/);
  assert.equal(en.xi_ji_text, 'Favors Direct Wealth as helpers. Avoid Rob Wealth; Friend feeds the unfavorable as Enemy God; guard against it especially.');
  assert.match(en.avoid_text, /Metal territory/);
  assert.match(en.yong_shen_text, /Thriving Structure \(used in reverse\) takes Officer, Wealth and Eating God as useful/);
});

test('缺五神时返回 null', () => {
  assert.equal(buildUserBlocks(userBlocksInputFromDetail({})), null);
});
