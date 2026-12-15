'use strict';
// 八字档案「按需翻译」（Justin 2026-12-02 拍板）：英文界面打开中文生成的档案时，
// 把页面上显示的中文句子（LLM 三段、反馈纠偏、引擎存库的说明句）一次翻成英文，
// 译文存进 bazi_detail.translations['en-US']，以后直接读，不再调模型。
// 重新推演会整体重写 bazi_detail，旧译文随之作废。

const CJK_RE = /[㐀-鿿]/;
const MAX_TEXTS = 200;
const MAX_TEXT_LENGTH = 4000;
const BATCH_SIZE = 30;
const TRANSLATION_LOCALES = new Set(['en-US']);

// 档案表里会显示到页面上的文本列（bazi_detail 另行整体遍历）
const PROFILE_TEXT_COLUMNS = [
  'bazi_summary',
  'display_yuanju_core', 'display_current_dayun', 'display_current_liunian',
  'llm_yuanju_core', 'llm_current_dayun', 'llm_current_liunian',
  'engine_yuanju_core', 'engine_current_dayun', 'engine_current_liunian',
  'calibrated_yuanju_core', 'calibrated_current_dayun', 'calibrated_current_liunian',
  'strength_basis',
];

const normalize = (text) => String(text == null ? '' : text).trim();

/** 档案里出现过的全部字符串（含 CJK），用来核对前端请求的句子确实来自这份档案 */
function collectProfileStrings(profile) {
  const out = new Set();
  const add = (value) => {
    const text = normalize(value);
    if (text && CJK_RE.test(text)) out.add(text);
  };
  (function walk(node, depth) {
    if (node == null || depth > 12) return;
    if (typeof node === 'string') { add(node); return; }
    if (Array.isArray(node)) { node.forEach((item) => walk(item, depth + 1)); return; }
    if (typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (key === 'translations') continue;
        walk(value, depth + 1);
      }
    }
  })(profile && profile.bazi_detail, 0);
  for (const column of PROFILE_TEXT_COLUMNS) add(profile && profile[column]);
  return out;
}

/** 前端发来的句子：去重、去空、只留含中文且确实出自档案的，限量 */
function selectTextsToTranslate(requested, profile, existingMap = {}) {
  const known = collectProfileStrings(profile);
  const picked = [];
  const seen = new Set();
  for (const raw of Array.isArray(requested) ? requested : []) {
    const text = normalize(raw);
    if (!text || seen.has(text) || text.length > MAX_TEXT_LENGTH) continue;
    if (!CJK_RE.test(text) || !known.has(text) || existingMap[text]) continue;
    seen.add(text);
    picked.push(text);
    if (picked.length >= MAX_TEXTS) break;
  }
  return picked;
}

function chunk(list, size = BATCH_SIZE) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function buildTranslatePrompt(texts, glossaryBlock) {
  const system = [
    'You translate Chinese Bazi (Four Pillars) chart readings into natural, plain English for a general reader.',
    'Rules:',
    '- Translate every item faithfully. Keep the meaning, tone and every judgment; do not add, soften or drop anything.',
    '- Use the glossary names below for Bazi terms. Write Heavenly Stems and Earthly Branches in pinyin (e.g. 庚申 → Geng Shen).',
    '- Keep numbers, percentages and scores exactly as written.',
    '- Book titles in 《》 become plain English or pinyin titles without the brackets.',
    '- Output JSON only: {"t": [ ...translations... ]} with exactly one string per input item, in the same order.',
    glossaryBlock || '',
  ].filter(Boolean).join('\n');
  const user = JSON.stringify({ items: texts });
  return { system, user };
}

/** 解析模型结果；条数不符或某条仍含中文时，该条不收（下次再翻） */
function parseTranslateResult(result, texts) {
  const list = result && Array.isArray(result.t) ? result.t : null;
  const map = {};
  if (!list || list.length !== texts.length) return map;
  texts.forEach((zh, index) => {
    const en = normalize(list[index]);
    if (!en) return;
    // 允许少量括注汉字（如 Rob Wealth (劫财)），整段中文占比过高视为没翻
    const cjkCount = (en.match(/[㐀-鿿]/g) || []).length;
    if (cjkCount > Math.max(6, en.length * 0.1)) return;
    map[zh] = en;
  });
  return map;
}

function readTranslationMap(detail, locale) {
  const entry = detail && detail.translations && detail.translations[locale];
  return (entry && entry.map && typeof entry.map === 'object') ? entry.map : {};
}

function withTranslations(detail, locale, map, glossaryVersion) {
  const translations = { ...((detail && detail.translations) || {}) };
  translations[locale] = { g: glossaryVersion, map };
  return { ...(detail || {}), translations };
}

module.exports = {
  CJK_RE,
  MAX_TEXTS,
  TRANSLATION_LOCALES,
  collectProfileStrings,
  selectTextsToTranslate,
  chunk,
  buildTranslatePrompt,
  parseTranslateResult,
  readTranslationMap,
  withTranslations,
};
