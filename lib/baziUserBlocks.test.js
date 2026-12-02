'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { _buildUserBlocks } = require('./baziCore.js');

const strong = { strongWeak: '身强' };
const fav = (fiveShens) => ({ five_shens: fiveShens, tiaohou_detail: { primary_gods: [{ gan: '丁' }] } });

test('喜忌方向：忌神与仇神之间不出现「；，」', () => {
  const blocks = _buildUserBlocks(fav({ yong: '正官', xi: [], ji: ['劫财'], chou: ['比肩'] }), strong, '建禄格', null, '庚');
  assert.equal(blocks.xi_ji_text, '忌劫财，比肩助忌为仇，尤须防范');
  assert.ok(!/；，|，，|；；/.test(blocks.xi_ji_text));
});

test('喜忌方向：喜、忌、仇齐全时分号只出现在喜与忌之间', () => {
  const blocks = _buildUserBlocks(fav({ yong: '正官', xi: ['正财'], ji: ['劫财'], chou: ['比肩'] }), strong, '建禄格', null, '庚');
  assert.equal(blocks.xi_ji_text, '喜财星相辅；忌劫财，比肩助忌为仇，尤须防范');
});

test('注意警示：忌神五行按日主推算（庚金日主比劫属金，不是火）', () => {
  const blocks = _buildUserBlocks(fav({ yong: '正官', xi: [], ji: ['劫财'], chou: ['比肩'] }), strong, '建禄格', null, '庚');
  assert.match(blocks.avoid_text, /走金地/);
  assert.doesNotMatch(blocks.avoid_text, /火地/);
});

test('注意警示：其他日主也按五行生克推算', () => {
  // 甲木日主：官杀为金，财为土
  const blocks = _buildUserBlocks(fav({ yong: '正印', xi: [], ji: ['七杀'], chou: ['正财'] }), { strongWeak: '身弱' }, '七杀格', null, '甲');
  assert.match(blocks.avoid_text, /走金、土地/);
});
