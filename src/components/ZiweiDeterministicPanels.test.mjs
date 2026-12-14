import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zhZiwei from '../i18n/locales/zh-CN/ziwei.mjs';
import enZiwei from '../i18n/locales/en-US/ziwei.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function resolveKey(obj, dotPath) {
  return dotPath.split('.').reduce((cur, part) => (cur && typeof cur === 'object' ? cur[part] : undefined), obj);
}

const VUE_FILES = [
  'src/components/ZiweiChartPanel.vue',
  'src/components/ZiweiReadingPanel.vue',
  'src/components/ZiweiDynamicPanel.vue',
];

test('紫微三组件引用的全部静态 i18n 键在 zh-CN 与 en-US 中均存在', () => {
  for (const rel of VUE_FILES) {
    const src = readFileSync(path.join(ROOT, rel), 'utf8');
    const matches = [...src.matchAll(/\bt\(\s*['"](ziwei\.[^'"]+)['"]/g)];
    assert.ok(matches.length > 0, `${rel} 应使用 i18n 词条`);
    for (const [, fullKey] of matches) {
      const subKey = fullKey.replace(/^ziwei\./, '');
      assert.notEqual(resolveKey(zhZiwei, subKey), undefined, `${rel} 缺少 zh-CN 键: ${fullKey}`);
      assert.notEqual(resolveKey(enZiwei, subKey), undefined, `${rel} 缺少 en-US 键: ${fullKey}`);
    }
  }
});

test('紫微三组件满足设计 Spec 核心边界约束', () => {
  const chartVue = readFileSync(path.join(ROOT, 'src/components/ZiweiChartPanel.vue'), 'utf8');
  const readingVue = readFileSync(path.join(ROOT, 'src/components/ZiweiReadingPanel.vue'), 'utf8');
  const dynamicVue = readFileSync(path.join(ROOT, 'src/components/ZiweiDynamicPanel.vue'), 'utf8');

  // 模块 A：空宫诚实提示、疾厄宫健康边界、M3 修正盘面联动高亮
  assert.ok(chartVue.includes('selectedInsight?.is_empty'), '模块 A 应处理空宫诚实提示');
  assert.ok(chartVue.includes('selectedInsight?.is_health_palace'), '模块 A 应包含疾厄宫健康边界提示');
  assert.ok(chartVue.includes('mod-hit-pos') && chartVue.includes('mod-hit-neg'), '盘面应支持 M3 修正联动高亮');
  assert.ok(chartVue.includes('dyn-repeated'), '盘面应支持 L5 双重引动标注');

  // 模块 B：四主题切换、L2 三态、L4 维度覆盖与三档强度、demoted_by 溯源
  assert.ok(readingVue.includes("['overall', 'career', 'wealth', 'relationship']"), '模块 B 应支持四主题切换');
  assert.ok(readingVue.includes('formed_unverified_breaks'), '模块 B 应显式区分破格待核状态');
  assert.ok(readingVue.includes('sup.demoted_by'), '模块 B 应可展开展示 demoted_by 覆写溯源');
  assert.ok(readingVue.includes('ziwei.reading.strength.'), '模块 B 应使用三档强度徽章');

  // 模块 C：大限重于流年双卡、双重引动、insufficient_evidence 诚实边界条
  assert.ok(dynamicVue.includes('decadal_summary') && dynamicVue.includes('yearly_summary'), '模块 C 应并列呈现大限与流年');
  assert.ok(dynamicVue.includes('repeated_focus_palaces'), '模块 C 应展示跨层双重引动');
  assert.ok(dynamicVue.includes("delta.change === 'insufficient_evidence'"), '模块 C 应在无动态命题时展示诚实边界条');
});
