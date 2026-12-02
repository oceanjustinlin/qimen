'use strict';
// 八字「天机锦囊」四句结构化断语（用神说明 / 喜忌方向 / 大运指引 / 注意警示）+ 命局定性一行。
// 引擎建档时用它生成简体存库；前端用同一份逻辑按库里的结构化字段现拼，
// 这样旧档案也能拿到修正后的句子，英文界面直接出英文，不用翻译。
// 浏览器端经 vite sharedCjsInterop 引用：本文件不能 require 任何模块；
// 英文术语名由调用方通过 options.name 传入（前端传 symbolName，引擎不传）。

const GAN_TO_WX = { '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土', '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水' };
const WX_SHENG = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
const WX_KE = { '木': '土', '土': '水', '水': '火', '火': '金', '金': '木' };

// 简体断语里十神的惯用称呼
const SHEN_TO_WX_NAME = {
  '正印': '印星', '偏印': '枭印', '比肩': '比肩', '劫财': '劫财',
  '食神': '食神', '伤官': '伤官', '正财': '财星', '偏财': '偏财',
  '正官': '官星', '七杀': '七杀'
};

// 格局表 xianShenTypical 里出现的类称（英文）
const CLASS_NAME_EN = {
  '印绶': 'Resource', '财星': 'Wealth', '官星': 'Officer', '食伤': 'Output', '比劫': 'Companions'
};
const SHUN_NI_EN = { '顺用': 'used directly', '逆用': 'used in reverse' };

/** 十神 → 五行：比劫同我、印生我、食伤我生、财我克、官杀克我 */
function shenToWx(dayGan, shen) {
  const me = GAN_TO_WX[dayGan];
  if (!me) return '';
  const shengMe = Object.keys(WX_SHENG).find((wx) => WX_SHENG[wx] === me);
  const keMe = Object.keys(WX_KE).find((wx) => WX_KE[wx] === me);
  const map = {
    '比肩': me, '劫财': me,
    '正印': shengMe, '偏印': shengMe,
    '食神': WX_SHENG[me], '伤官': WX_SHENG[me],
    '正财': WX_KE[me], '偏财': WX_KE[me],
    '正官': keMe, '七杀': keMe
  };
  return map[shen] || '';
}

const uniq = (list) => [...new Set(list)];

function joinEn(list) {
  const items = list.filter(Boolean);
  if (items.length <= 1) return items[0] || '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function buildZh(input) {
  const { yong, xi, ji, chou, confidence, strongWeak, geJu, geJuInfo, tiaohouPrimary, dayGan } = input;
  const yongWxLabel = SHEN_TO_WX_NAME[yong] || yong;
  const xiNames = xi.map((s) => SHEN_TO_WX_NAME[s] || s);
  const jiNames = ji.map((s) => SHEN_TO_WX_NAME[s] || s);
  const chouNames = chou.map((s) => SHEN_TO_WX_NAME[s] || s);

  const confLabel = confidence === 'LOW' ? '（中和命，参考）' : '';
  const summary = `${strongWeak} · ${geJu} · 用${yongWxLabel}${confLabel}`;

  const tiaohouText = tiaohouPrimary.length ? `调候首取${tiaohouPrimary.join('、')}，` : '';
  const swText = strongWeak === '身弱' ? '日主身弱需生扶，' : strongWeak === '身强' ? '日主身强需泄克，' : '日主中和，';
  const gejuText = geJuInfo ? `${geJu}（${geJuInfo.shunNi}）以${geJuInfo.xianShenTypical}为用，` : '';
  const yongVerdict = confidence === 'LOW'
    ? `此命五行趋于中和，用神不专一，${yongWxLabel}综合评分最高，可作参考，大运吉凶变化较缓。`
    : `${tiaohouText}${swText}${gejuText}综合取${yongWxLabel}为命局用神。`;

  const xiPart = xiNames.length ? `喜${xiNames.join('、')}相辅` : '';
  const jiPart = jiNames.length ? `忌${jiNames.join('、')}` : '';
  const chouPart = chouNames.length ? `${chouNames.join('、')}助忌为仇，尤须防范` : '';
  // 「忌X」与「Y助忌为仇」是一句话，用逗号连；与「喜…」之间用分号
  const jiChou = [jiPart, chouPart].filter(Boolean).join('，');
  const xiJiText = [xiPart, jiChou].filter(Boolean).join('；') || '喜忌需结合岁运细看。';

  const goodDayun = xi.slice(0, 2);
  const badDayun = [...ji, ...chou].slice(0, 2);
  const goodDirText = goodDayun.length
    ? `大运喜走${goodDayun.map((s) => SHEN_TO_WX_NAME[s] || s).join('、')}方向`
    : '大运方向需结合用神五行细看';
  const badDirText = badDayun.length
    ? `，最忌${badDayun.map((s) => SHEN_TO_WX_NAME[s] || s).join('、')}运`
    : '';
  const dayunGuide = `${goodDirText}${badDirText}，岁运与用神同气则顺，克冲用神则需防波折。`;

  const jiWx = uniq([...ji, ...chou].map((s) => shenToWx(dayGan, s)).filter(Boolean)).join('、');
  const avoidText = [...jiNames, ...chouNames].length
    ? `原局最忌${[...jiNames, ...chouNames].join('、')}透干或流年大运走${jiWx ? jiWx + '地' : '忌神方向'}，易生压制、阻滞或健康财运波动。`
    : '暂无显著忌神需特别警示，保持当前格局顺势运行为宜。';

  return { summary, yong_shen_text: yongVerdict, xi_ji_text: xiJiText, dayun_guide: dayunGuide, avoid_text: avoidText };
}

function buildEn(input, name) {
  const { yong, xi, ji, chou, confidence, strongWeak, geJu, geJuInfo, tiaohouPrimary, dayGan } = input;
  const n = (zh) => (zh ? name(zh) || zh : '');
  const yongEn = n(yong);
  const xiEn = xi.map(n);
  const jiEn = ji.map(n);
  const chouEn = chou.map(n);

  const confLabel = confidence === 'LOW' ? ' (balanced chart, for reference)' : '';
  const summary = `${n(strongWeak)} · ${n(geJu)} · Useful: ${yongEn}${confLabel}`;

  let yongVerdict;
  if (confidence === 'LOW') {
    yongVerdict = `The five elements are fairly balanced and no single Useful God stands out. ${yongEn} scores highest overall and serves as a reference; luck cycles shift things only gradually.`;
  } else {
    const parts = [];
    if (tiaohouPrimary.length) parts.push(`Climate balance first calls for ${joinEn(tiaohouPrimary.map(n))}.`);
    parts.push(strongWeak === '身弱'
      ? 'A weak Day Master needs support.'
      : strongWeak === '身强' ? 'A strong Day Master needs draining and restraint.' : 'The Day Master is balanced.');
    if (geJuInfo) {
      const useful = String(geJuInfo.xianShenTypical || '').split('、').map((s) => CLASS_NAME_EN[s] || n(s)).filter(Boolean);
      const how = SHUN_NI_EN[geJuInfo.shunNi] || n(geJuInfo.shunNi);
      parts.push(`${n(geJu)} (${how}) takes ${joinEn(useful)} as useful.`);
    }
    parts.push(`Overall, ${yongEn} is taken as the chart's Useful God.`);
    yongVerdict = parts.join(' ');
  }

  const xiJiParts = [];
  if (xiEn.length) xiJiParts.push(`Favors ${joinEn(xiEn)} as helpers.`);
  const avoidParts = [];
  if (jiEn.length) avoidParts.push(`Avoid ${joinEn(jiEn)}`);
  if (chouEn.length) {
    avoidParts.push(`${joinEn(chouEn)} ${chouEn.length > 1 ? 'feed' : 'feeds'} the unfavorable as Enemy God${chouEn.length > 1 ? 's' : ''}; guard against ${chouEn.length > 1 ? 'them' : 'it'} especially`);
  }
  if (avoidParts.length) xiJiParts.push(`${avoidParts.join('; ')}.`);
  const xiJiText = xiJiParts.join(' ') || 'Read favor and avoid together with the luck cycles.';

  const goodDayun = xi.slice(0, 2).map(n);
  const badDayun = [...ji, ...chou].slice(0, 2).map(n);
  const goodDir = goodDayun.length
    ? `Luck pillars favor ${joinEn(goodDayun)}`
    : "Read the luck pillars against the Useful God's element";
  const badDir = badDayun.length ? `; worst are ${joinEn(badDayun)} pillars` : '';
  const dayunGuide = `${goodDir}${badDir}. Luck that shares the Useful God's qi runs smoothly; luck that clashes with or controls it calls for caution.`;

  const all = [...jiEn, ...chouEn];
  const jiWx = uniq([...ji, ...chou].map((s) => shenToWx(dayGan, s)).filter(Boolean)).map(n);
  const avoidText = all.length
    ? `The chart most fears ${joinEn(all)} revealed in the stems, or annual and luck pillars moving into ${jiWx.length ? `${joinEn(jiWx)} territory` : 'the unfavorable direction'}; this can bring pressure, blockage, or swings in health and finances.`
    : 'No prominent unfavorable god needs a special warning; let the current structure run its course.';

  return { summary, yong_shen_text: yongVerdict, xi_ji_text: xiJiText, dayun_guide: dayunGuide, avoid_text: avoidText };
}

/**
 * @param {object} input { fiveShens, strongWeak, geJu, geJuInfo, tiaohouPrimary: string[], dayGan }
 * @param {object} [options] { locale: 'zh-CN' | 'en-US', name: (zh) => english }
 */
function buildUserBlocks(input, options = {}) {
  const fiveShens = input && input.fiveShens;
  if (!fiveShens || !fiveShens.yong) return null;
  const normalized = {
    yong: fiveShens.yong,
    xi: fiveShens.xi || [],
    ji: fiveShens.ji || [],
    chou: fiveShens.chou || [],
    confidence: fiveShens.yong_confidence || 'MEDIUM',
    strongWeak: input.strongWeak || '',
    geJu: input.geJu || '',
    geJuInfo: input.geJuInfo || null,
    tiaohouPrimary: (input.tiaohouPrimary || []).filter(Boolean),
    dayGan: input.dayGan || '',
  };
  if (options.locale === 'en-US') return buildEn(normalized, options.name || ((x) => x));
  return buildZh(normalized);
}

/** 从存库的 bazi_detail 取出 buildUserBlocks 需要的字段 */
function userBlocksInputFromDetail(detail, profile) {
  if (!detail || !detail.five_shens) return null;
  return {
    fiveShens: detail.five_shens,
    strongWeak: detail.strong_weak || (profile && profile.strong_weak) || '',
    geJu: detail.geju || (profile && profile.geju) || '',
    geJuInfo: detail.geju_info || null,
    tiaohouPrimary: ((detail.tiaohou_detail && detail.tiaohou_detail.primary_gods) || []).map((g) => g && g.gan),
    dayGan: (detail.ri_zhu && detail.ri_zhu[0]) || '',
  };
}

module.exports = { buildUserBlocks, userBlocksInputFromDetail, shenToWx };
