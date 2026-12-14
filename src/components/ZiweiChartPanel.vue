<template>
  <section class="ziwei-panel">
    <div v-if="error" class="zw-state zw-error">{{ error }}</div>
    <div v-else-if="!astrolabe" class="zw-state">{{ t('ziwei.loading') }}</div>
    <template v-else>
      <div class="zw-toolbar">
        <div class="zw-toolbar-top">
          <div class="zw-seg" role="group" :aria-label="t('ziwei.viewMode')">
            <button type="button" :aria-pressed="view === 'sanhe'" @click="view = 'sanhe'">{{ t('ziwei.sanhe') }}</button>
            <button type="button" :aria-pressed="view === 'sihua'" @click="view = 'sihua'">{{ t('ziwei.sihua') }}</button>
          </div>
          <div v-if="modHighlight" class="zw-highlight-bar">
            <span>{{ t('ziwei.reading.highlightActive', { label: modHighlight.label, palaces: highlightPalaceNames }) }}</span>
            <button type="button" @click="modHighlight = null">{{ t('ziwei.reading.clearHighlight') }}</button>
          </div>
        </div>
        <div class="zw-layer-note">
          <template v-if="!layerInfo">{{ t('ziwei.current') }}<b>{{ t('ziwei.natalChart') }}</b><span class="zw-hint">{{ t('ziwei.layerHint') }}</span></template>
          <template v-else>
            {{ t('ziwei.current') }}<b>{{ layerInfo.title }} · {{ layerInfo.ganzhi }}</b>
            <span v-for="(star, k) in layerInfo.mutagens" :key="star" class="zw-inline">{{ star }}<i :class="['mu', 'o', 'mu-' + MUTAGENS[k]]">{{ MUTAGENS[k] }}</i></span>
          </template>
        </div>
      </div>

      <div class="zw-board-scroll">
        <div ref="boardRef" class="zw-board" :aria-label="t('ziwei.boardAria')">
          <button
            v-for="cell in palaceCells"
            :key="cell.index"
            type="button"
            :class="[
              'zw-palace',
              cell.state,
              {
                'mod-hit-pos': cell.modHit === 'strengthen',
                'mod-hit-neg': cell.modHit === 'weaken',
                'dyn-repeated': cell.dynRepeated,
              },
            ]"
            :style="{ gridRow: cell.row, gridColumn: cell.col }"
            :data-i="cell.index"
            :aria-pressed="cell.index === selected"
            :aria-label="`${cell.palace.name} ${cell.palace.heavenlyStem}${cell.palace.earthlyBranch}`"
            @click="selectPalaceIndex(cell.index)"
          >
            <div class="zw-stars">
              <span v-for="star in cell.stars" :key="star.key" :class="['st', star.cls]">
                <span class="nm"><span v-for="(ch, ci) in star.name" :key="ci">{{ ch }}</span></span>
                <span v-if="star.showBrightness" class="br">{{ star.brightness }}</span>
                <i v-if="star.mutagen" :class="['mu', 'mu-' + star.mutagen]" :title="t('ziwei.natalMutagen', { m: star.mutagen })">{{ star.mutagen }}</i>
                <i v-if="star.periodMutagen" :class="['mu', 'o', 'mu-' + star.periodMutagen]" :title="t('ziwei.periodMutagen', { m: star.periodMutagen })">{{ star.periodMutagen }}</i>
                <i v-for="mark in star.marks" :key="mark.kind + mark.mutagen" :class="['zi', 'c-' + mark.mutagen]" :title="mark.kind === 'self' ? t('ziwei.selfMutagen', { m: mark.mutagen }) : t('ziwei.oppositeMutagen', { m: mark.mutagen })">{{ mark.kind === 'self' ? '↓' : '↗' }}</i>
              </span>
            </div>
            <div class="zw-ages">流年 {{ cell.flowAges }}<br><span class="xl">小限 {{ cell.smallAges }}</span></div><!-- i18n-ignore 盘面格子保持汉字 -->
            <div class="zw-foot">
              <div>
                <div class="gods">{{ cell.palace.boshi12 }} · {{ cell.palace.jiangqian12 }} · {{ cell.palace.suiqian12 }}</div>
                <div class="range">{{ cell.palace.decadal.range[0] }}–{{ cell.palace.decadal.range[1] }}</div>
                <div class="mid">
                  <span class="pname">{{ cell.palace.name }}</span>
                  <span v-if="cell.periodName" class="tag pp">{{ cell.periodName }}</span>
                  <span v-if="cell.dynRepeated" class="tag dyn-rep">★{{ t('ziwei.reading.dynamic.boardRepeatedTag') }}</span>
                  <span v-else-if="cell.dynActivated" class="tag dyn-hit">{{ t('ziwei.reading.dynamic.boardActivatedTag') }}</span>
                  <span v-if="cell.palace.isBodyPalace" class="tag body">身</span><!-- i18n-ignore 盘面格子 -->
                </div>
              </div>
              <div class="right">
                <span class="cs">{{ cell.palace.changsheng12 }}</span>
                <span class="gz"><span>{{ cell.palace.heavenlyStem }}</span><span>{{ cell.palace.earthlyBranch }}</span></span>
              </div>
            </div>
          </button>

          <div class="zw-center">
            <h3><span :data-i18n-skip="profile?.name ? '' : null">{{ profile?.name || t('ziwei.owner') }}</span> <small>{{ centerInfo.yinyangGender }} · {{ astrolabe.fiveElementsClass }}</small></h3>
            <dl>
              <dt>{{ isSolarTime ? t('ziwei.trueSolar') : t('ziwei.clockTime') }}</dt>
              <dd>{{ astrolabe.solarDate }} {{ pad(input.hour) }}:{{ pad(input.minute) }}</dd>
              <dt>{{ t('ziwei.lunar') }}</dt><dd>{{ astrolabe.lunarDate }} {{ astrolabe.time }}</dd>
            </dl>
            <div class="zw-pillars">
              <span class="lab">{{ t('ziwei.pillars') }}</span>
              <b v-for="(ch, k) in centerInfo.pillarChars" :key="k" :class="WX_CLASS[ch]">{{ ch }}</b>
            </div>
            <div class="zw-decades">
              <span v-for="d in centerInfo.decades" :key="d.start">{{ d.stem }}<br>{{ d.branch }}<br><small>{{ t('ziwei.age', { age: d.start }) }}</small></span>
            </div>
            <dl>
              <dt>{{ t('ziwei.soulBody') }}</dt><dd>{{ astrolabe.soul }} / {{ astrolabe.body }}　{{ t('ziwei.bodyPalace', { palace: centerInfo.bodyPalace }) }}</dd>
              <dt>{{ t('ziwei.natalSihua') }}</dt>
              <dd class="zw-legend">
                <span v-for="m in MUTAGENS" :key="m" class="zw-inline">{{ centerInfo.natal[m] }}<i :class="['mu', 'mu-' + m]">{{ m }}</i></span>
              </dd>
            </dl>
          </div>

          <svg class="zw-lines" :viewBox="`0 0 ${lines.width} ${lines.height}`" aria-hidden="true">
            <template v-if="view === 'sanhe' && lines.points">
              <polygon class="tri" :points="lines.points.tri" />
              <line class="tri" v-bind="lines.points.opp" />
            </template>
            <template v-else-if="lines.fly">
              <defs>
                <marker v-for="f in lines.fly" :id="`zw-ah-${uid}-${f.k}`" :key="'m' + f.k" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" :class="'f-' + f.mutagen" />
                </marker>
              </defs>
              <g v-for="f in lines.fly" :key="'l' + f.k" :class="'s-' + f.mutagen">
                <line class="fly" :x1="f.x1" :y1="f.y1" :x2="f.x2" :y2="f.y2" :marker-end="`url(#zw-ah-${uid}-${f.k})`" />
                <text :x="f.tx" :y="f.ty" text-anchor="middle">{{ f.mutagen }}</text>
              </g>
            </template>
          </svg>
        </div>
      </div>

      <div class="zw-strips">
        <div class="strip">
          <div class="lab">{{ t('ziwei.decade') }}</div>
          <div class="cells">
            <button type="button" class="cell" :aria-pressed="layer === 'natal'" @click="selectNatal"><b>{{ t('ziwei.natal') }}</b>{{ t('ziwei.natalSub') }}</button>
            <button
              v-for="d in decadalCells" :key="d.index" type="button" :class="['cell', { now: d.isNow }]"
              :aria-pressed="layer === 'decadal' && d.index === horoscope.decadal.index"
              @click="selectDecadal(d.start)"
            ><b>{{ d.start }}–{{ d.end }}</b>{{ d.ganzhi }}</button>
          </div>
        </div>
        <div class="strip">
          <div class="lab">{{ t('ziwei.year') }}</div>
          <div class="cells">
            <button
              v-for="y in yearCells" :key="y.year" type="button" :class="['cell', { now: y.isNow }]"
              :aria-pressed="(layer === 'yearly' || layer === 'monthly') && y.year === target.getFullYear()"
              @click="selectYear(y.year)"
            ><b>{{ y.year }}</b>{{ t('ziwei.age', { age: y.age }) }} {{ y.ganzhi }}</button>
          </div>
        </div>
        <div class="strip">
          <div class="lab">{{ t('ziwei.month') }}</div>
          <div class="cells">
            <button
              v-for="m in monthCells" :key="m.label" type="button" class="cell" :disabled="!m.date"
              :aria-pressed="layer === 'monthly' && m.branch === horoscope.monthly.earthlyBranch"
              @click="selectMonth(m)"
            ><b>{{ m.label }}</b>{{ target.getFullYear() }}</button>
          </div>
        </div>
      </div>

      <!-- 模块 A：当前选中宫位即时解读卡（升级原 zw-detail） -->
      <div class="zw-detail" aria-live="polite">
        <div class="zw-detail-head">
          <div>
            <div class="zw-detail-title-row">
              <span class="zw-badge">{{ t('ziwei.reading.badgeInstant') }}</span>
              <h4>{{ detail.title }}</h4>
              <span v-if="detail.periodName" class="zw-period-chip">
                {{ periodPalaceLabel }} · {{ ziweiLabel(detail.periodName, 'palace', locale) }}
              </span>
            </div>
            <div v-if="detail.starGroups[0].stars.length" class="zw-major-chips">
              <span v-for="star in detail.starGroups[0].stars" :key="star.name" class="zw-star-pill">
                {{ ziweiLabel(star.name, 'star', locale) }}
                <small v-if="star.brightness">{{ star.brightness }}</small>
                <i v-if="star.mutagen" :class="['mu', 'mu-' + star.mutagen]">{{ star.mutagen }}</i>
              </span>
            </div>
          </div>
        </div>

        <div v-if="selectedInsight?.is_health_palace" class="zw-health-notice">
          {{ t('ziwei.reading.healthNotice') }}
        </div>

        <!-- 空宫诚实提示 -->
        <div v-if="selectedInsight?.is_empty" class="zw-empty-box">
          <strong>{{ t('ziwei.reading.emptyPalaceTitle') }}</strong>
          <p v-if="selectedInsight.borrow?.stars?.length">
            {{
              t('ziwei.reading.emptyPalaceDesc', {
                opposite: ziweiLabel(selectedInsight.borrow.borrowed_from, 'palace', locale),
                stars: selectedInsight.borrow.stars.map((s) => ziweiLabel(s, 'star', locale)).join(t('ziwei.listSep')),
              })
            }}
          </p>
          <p v-else>{{ t('ziwei.reading.emptyPalaceNoOpposite') }}</p>
          <button
            v-if="selectedInsight.borrow"
            type="button"
            class="zw-jump-btn"
            @click="selectPalaceIndex(selectedInsight.borrow.opposite_index)"
          >
            {{ t('ziwei.reading.jumpOpposite', { opposite: ziweiLabel(selectedInsight.borrow.borrowed_from, 'palace', locale) }) }} →
          </button>
        </div>

        <!-- 星入宫核心解读区块 -->
        <div v-else-if="selectedInsight?.hits?.length" class="zw-hit-list">
          <article v-for="hit in selectedInsight.hits" :key="hit.proposition_id" class="zw-hit-card">
            <div class="zw-hit-head">
              <div class="zw-hit-title-group">
                <span class="zw-star-tag">{{ ziweiLabel(hit.star, 'star', locale) }}</span>
                <h5>{{ hit.title }}</h5>
              </div>
              <span
                :class="['zw-tier', `tier-${hit.strength}`]"
                :title="t('ziwei.reading.strength.tip')"
              >
                {{ t(`ziwei.reading.strength.${hit.strength}`) }}
              </span>
            </div>

            <p class="zw-hit-prose">{{ hit.text }}</p>

            <div v-if="hit.applied_modifiers.length" class="zw-mod-block">
              <div class="zw-mod-label">{{ t('ziwei.reading.modifiersHeading') }}</div>
              <div class="zw-mod-row">
                <button
                  v-for="mod in hit.applied_modifiers"
                  :key="mod.modifier_id"
                  type="button"
                  :class="[
                    'zw-mod-chip',
                    mod.effect === 'strengthen' ? 'pos' : 'neg',
                    { active: modHighlight?.key === `${selectedInsight.palace_key}::${mod.modifier_id}` },
                  ]"
                  :title="mod.note"
                  @click="toggleModifierHighlight({
                    key: `${selectedInsight.palace_key}::${mod.modifier_id}`,
                    palaceName: selectedInsight.palace_key,
                    label: palaceModifierLabel(mod, selectedInsight),
                    effect: mod.effect,
                    indexes: mod.highlight_palace_indexes,
                  })"
                >
                  {{ mod.effect === 'strengthen' ? '▲' : '▼' }} {{ palaceModifierLabel(mod, selectedInsight) }}
                </button>
              </div>
            </div>
          </article>
        </div>
        <div v-else-if="!knowledgeBundle" class="zw-engine-loading">{{ t('ziwei.reading.loading') }}</div>

        <!-- 折叠抽屉：增强/减弱条件 · 三方夹宫 · 原始星曜参数 · 典籍出处 -->
        <div class="zw-drawer-wrap">
          <button type="button" class="zw-drawer-toggle" @click="drawerOpen = !drawerOpen">
            {{ drawerOpen ? `▾ ${t('ziwei.reading.collapseDrawer')}` : `▸ ${t('ziwei.reading.expandDrawer')}` }}
          </button>

          <div v-if="drawerOpen" class="zw-drawer-body">
            <template v-if="selectedInsight?.hits?.length">
              <div v-for="hit in selectedInsight.hits" :key="'cond-' + hit.proposition_id" class="zw-cond-group">
                <div v-if="hit.modifier_notes?.strengthen" class="zw-cond-line pos">
                  <b>{{ t('ziwei.reading.strengthenCond') }}：</b>{{ hit.modifier_notes.strengthen }}
                </div>
                <div v-if="hit.modifier_notes?.weaken" class="zw-cond-line neg">
                  <b>{{ t('ziwei.reading.weakenCond') }}：</b>{{ hit.modifier_notes.weaken }}
                </div>
                <div v-if="hit.sources.length" class="zw-src-line">
                  <b>{{ t('ziwei.reading.sourcesLabel') }}：</b>
                  {{ hit.sources.map((s) => formatCitation(s)).join(t('ziwei.listSep')) }}
                </div>
              </div>
            </template>

            <div v-if="selectedInsight" class="zw-struct-grid">
              <div class="row">
                <span>{{ t('ziwei.reading.sanfangAus') }}</span>
                <span>{{ formatSanfangList(selectedInsight.sanfang.auspicious, selectedInsight.sanfang.lucun) }}</span>
              </div>
              <div class="row">
                <span>{{ t('ziwei.reading.sanfangMal') }}</span>
                <span>{{ formatSanfangList(selectedInsight.sanfang.malefic) }}</span>
              </div>
              <div class="row">
                <span>
                  {{
                    t('ziwei.reading.jiaSummary', {
                      before: ziweiLabel(selectedInsight.jia.before, 'palace', locale),
                      after: ziweiLabel(selectedInsight.jia.after, 'palace', locale),
                    })
                  }}
                </span>
                <span>{{ formatJiaPairs(selectedInsight.jia.pairs) }}</span>
              </div>
            </div>

            <div class="zw-raw-params">
              <div class="zw-raw-title">{{ t('ziwei.reading.rawParamsTitle') }}</div>
              <div v-if="detail.periodName" class="row"><span>{{ periodPalaceLabel }}</span><span>{{ ziweiLabel(detail.periodName, 'palace', locale) }}</span></div>
              <div v-for="group in detail.starGroups" :key="group.label" class="row">
                <span>{{ group.label }}</span>
                <span v-if="group.stars.length">
                  <span v-for="star in group.stars" :key="star.name" class="zw-inline zw-gap">{{ ziweiLabel(star.name, 'star', locale) }}<small v-if="star.brightness">{{ star.brightness }}</small><i v-if="star.mutagen" :class="['mu', 'mu-' + star.mutagen]">{{ star.mutagen }}</i></span>
                </span>
                <span v-else class="dim">{{ t('ziwei.none') }}</span>
              </div>
              <div class="row"><span>{{ t('ziwei.adjective') }}</span><span>{{ detail.adjective || t('ziwei.none') }}</span></div>
              <div class="row">
                <span>{{ t('ziwei.palaceSihua') }}</span>
                <span>{{ t('ziwei.stemPrefix', { stem: detail.stem }) }}<span v-for="f in detail.flying" :key="f.mutagen" class="zw-inline zw-gap">{{ ziweiLabel(f.star, 'star', locale) }}<i :class="['mu', 'mu-' + f.mutagen]">{{ f.mutagen }}</i>→{{ f.where }}</span></span>
              </div>
              <div class="row"><span>{{ t('ziwei.gods') }}</span><span>{{ detail.gods }}</span></div>
              <div class="row"><span>{{ t('ziwei.ages') }}</span><span>{{ detail.ages }}</span></div>
              <div class="row"><span>{{ t('ziwei.related') }}</span><span>{{ detail.related }}</span></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 模块 B：主题综合解读面板（L2 格局 + L4 静态结构与维度矩阵） -->
      <ZiweiReadingPanel
        v-if="topicReport"
        :report="topicReport"
        :bundle="knowledgeBundle"
        :palace-insights="palaceInsights"
        :topic="activeTopic"
        :active-highlight-key="modHighlight?.key || ''"
        @update:topic="activeTopic = $event"
        @select-palace="jumpToPalaceByName"
        @highlight-modifier="toggleModifierHighlight"
      />

      <!-- 模块 C：运限动态激活雷达（L5 大限重于流年 + 双重引动 + 诚实边界） -->
      <ZiweiDynamicPanel
        v-if="knowledgeBundle"
        :radar="dynamicRadar"
        :layer="layer"
        :topic="activeTopic"
        :current-year="currentCalendarYear"
        @select-palace="jumpToPalaceByName"
        @jump-year="selectYear"
      />

      <p class="zw-note">{{ t('ziwei.note') }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ziweiLabel } from '../i18n/ziweiLabels.mjs'
import {
  MUTAGENS,
  STEM_MUTAGENS,
  buildZiweiInput,
  createZiweiAstrolabe,
  flowYearAges,
  flyingTargets,
  lunarMonthDates,
  natalMutagens,
  relatedPalaceIndexes,
  selfMutagenMarks,
  toDateStr,
} from '../utils/ziweiChart.mjs'
import {
  astrolabeToCliChart,
  evaluateDynamicRadar,
  evaluatePalaceInsights,
  evaluateTopicReport,
  loadZiweiKnowledgeBundle,
} from '../utils/ziweiRuntimeEngine.mjs'
import ZiweiReadingPanel from './ZiweiReadingPanel.vue'
import ZiweiDynamicPanel from './ZiweiDynamicPanel.vue'

const props = defineProps({
  profile: { type: Object, default: null },
})
const { t, locale } = useI18n()

// i18n-ignore-start 盘面符号表
const GRID = { 巳: [1, 1], 午: [1, 2], 未: [1, 3], 申: [1, 4], 辰: [2, 1], 酉: [2, 4], 卯: [3, 1], 戌: [3, 4], 寅: [4, 1], 丑: [4, 2], 子: [4, 3], 亥: [4, 4] }
const SHORT = { 命宫: '命', 兄弟: '兄', 夫妻: '夫', 子女: '子', 财帛: '财', 疾厄: '疾', 迁移: '迁', 仆役: '友', 官禄: '官', 田宅: '田', 福德: '福', 父母: '父' }
const LAYER_PREFIX = { decadal: '大', yearly: '年', monthly: '月' }
const WX_CLASS = { 甲: 'wx-mu', 乙: 'wx-mu', 寅: 'wx-mu', 卯: 'wx-mu', 丙: 'wx-huo', 丁: 'wx-huo', 巳: 'wx-huo', 午: 'wx-huo', 戊: 'wx-tu', 己: 'wx-tu', 辰: 'wx-tu', 戌: 'wx-tu', 丑: 'wx-tu', 未: 'wx-tu', 庚: 'wx-jin', 辛: 'wx-jin', 申: 'wx-jin', 酉: 'wx-jin', 壬: 'wx-shui', 癸: 'wx-shui', 亥: 'wx-shui', 子: 'wx-shui' }
const PALACE_SUFFIX = '宫'
const MING_NAME = '命宫'
// i18n-ignore-end
const uid = Math.random().toString(36).slice(2, 8)
const currentCalendarYear = new Date().getFullYear()

const astrolabe = shallowRef(null)
const horoscope = shallowRef(null)
const knowledgeBundle = shallowRef(null)
const input = ref(null)
// 只有档案勾选了真太阳时（apparent/mean）才算真太阳时；clock 模式的 adjusted_birth_date 只含夏令时校正
const isSolarTime = computed(() => input.value?.timeSource === 'profile_adjusted' && ['apparent', 'mean'].includes(props.profile?.solar_time_mode))
const error = ref('')
const view = ref('sanhe')
const layer = ref('natal')
const selected = ref(0)
const target = ref(new Date())
const monthCells = shallowRef([])
const boardRef = ref(null)
const lines = reactive({ width: 0, height: 0, points: null, fly: null })

// 确定性解读扩展状态
const activeTopic = ref('overall')
const drawerOpen = ref(false)
const modHighlight = ref(null)

const pad = (n) => String(n).padStart(2, '0')
const pname = (name) => (name.endsWith(PALACE_SUFFIX) ? name : `${name}${PALACE_SUFFIX}`)

let astroModule = null
async function build() {
  error.value = ''
  astrolabe.value = null
  modHighlight.value = null
  if (!props.profile) return
  try {
    input.value = buildZiweiInput(props.profile)
    const [iztroMod, bundle] = await Promise.all([
      astroModule ? Promise.resolve({ astro: astroModule }) : import('iztro'),
      knowledgeBundle.value ? Promise.resolve(knowledgeBundle.value) : loadZiweiKnowledgeBundle(),
    ])
    astroModule = iztroMod.astro
    knowledgeBundle.value = bundle
    astrolabe.value = createZiweiAstrolabe(astroModule, input.value)
    layer.value = 'natal'
    monthCells.value = []
    setTarget(new Date())
    selected.value = astrolabe.value.palaces.findIndex((p) => p.name === MING_NAME)
  } catch (err) {
    error.value = err?.message || t('ziwei.error')
  }
}

function setTarget(date, { keepMonths = false } = {}) {
  const yearChanged = !target.value || target.value.getFullYear() !== date.getFullYear()
  target.value = date
  horoscope.value = astrolabe.value.horoscope(toDateStr(date), 6)
  if (!keepMonths && (yearChanged || !monthCells.value.length)) monthCells.value = lunarMonthDates(astrolabe.value, date.getFullYear())
}

// ================= 确定性引擎响应式输出 =================

const cliChart = computed(() => {
  if (!astrolabe.value) return null
  return astrolabeToCliChart(
    astrolabe.value,
    layer.value === 'natal' ? null : horoscope.value,
    layer.value === 'natal' ? null : toDateStr(target.value),
  )
})

const palaceInsights = computed(() => {
  if (!cliChart.value || !knowledgeBundle.value) return null
  return evaluatePalaceInsights(cliChart.value, knowledgeBundle.value)
})

const selectedInsight = computed(() => palaceInsights.value?.byIndex?.[selected.value] || null)

const topicReport = computed(() => {
  if (!cliChart.value || !knowledgeBundle.value) return null
  return evaluateTopicReport(cliChart.value, activeTopic.value, knowledgeBundle.value)
})

const dynamicRadar = computed(() => {
  if (layer.value === 'natal' || !cliChart.value?.horoscope?.decadal || !cliChart.value?.horoscope?.yearly || !knowledgeBundle.value) {
    return null
  }
  return evaluateDynamicRadar(
    cliChart.value,
    activeTopic.value,
    target.value.getFullYear(),
    knowledgeBundle.value,
    { staticAssessment: topicReport.value?.static_assessment || null },
  )
})

const dynamicActivatedSet = computed(() => {
  const list = dynamicRadar.value?.state_delta?.deltas?.[0]?.activated_palaces || []
  return new Set(list)
})

const dynamicRepeatedSet = computed(() => {
  const list = dynamicRadar.value?.state_delta?.deltas?.[0]?.repeated_focus_palaces || []
  return new Set(list)
})

const highlightPalaceNames = computed(() => {
  if (!modHighlight.value || !astrolabe.value) return ''
  return (modHighlight.value.indexes || [])
    .map((idx) => astrolabe.value.palaces[idx]?.name)
    .filter(Boolean)
    .map((name) => ziweiLabel(pname(name), 'palace', locale.value))
    .join(t('ziwei.listSep'))
})

function selectPalaceIndex(idx) {
  selected.value = idx
  modHighlight.value = null
}

function jumpToPalaceByName(palaceName) {
  if (!palaceInsights.value) return
  const insight = palaceInsights.value.byPalace[palaceName] || palaceInsights.value.byPalace[pname(palaceName)]
  if (!insight) return
  selected.value = insight.index
  modHighlight.value = null
  boardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function toggleModifierHighlight(payload) {
  if (modHighlight.value?.key === payload.key) {
    modHighlight.value = null
    return
  }
  modHighlight.value = payload
  boardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function palaceModifierLabel(mod, insight) {
  if (mod.suffix === 'jia-malefic' || mod.suffix === 'jia-auspicious') {
    const pairId = insight?.jia?.pairs?.[0]?.pair_id
    if (pairId) {
      const key = `ziwei.reading.jiaPair.${pairId}`
      const label = t(key)
      if (label !== key) return label
    }
  }
  const key = `ziwei.reading.modifierLabel.${mod.suffix}`
  const label = t(key)
  return label !== key ? label : t('ziwei.reading.modifierLabel.default')
}

function formatCitation(src) {
  return src.page
    ? t('ziwei.reading.sourceCitation', { book: src.book, page: src.page, title: src.title })
    : t('ziwei.reading.sourceCitationNoPage', { book: src.book, title: src.title })
}

function formatSanfangList(list = [], extra = []) {
  const merged = [...(extra || []), ...(list || [])]
  if (!merged.length) return t('ziwei.reading.sanfangNone')
  return merged
    .map((item) => `${ziweiLabel(item.star, 'star', locale.value)}@${ziweiLabel(item.palace, 'palace', locale.value)}`)
    .join(t('ziwei.listSep'))
}

function formatJiaPairs(pairs = []) {
  if (!pairs.length) return t('ziwei.reading.jiaNone')
  return pairs
    .map((p) => {
      const key = `ziwei.reading.jiaPair.${p.pair_id}`
      const name = t(key) !== key ? t(key) : p.pair_id
      const stars = (p.stars || []).map((s) => ziweiLabel(s, 'star', locale.value)).join('/')
      return `${name}（${stars}）`
    })
    .join(t('ziwei.listSep'))
}

// ================= 原有排盘视图计算 =================

const birthYear = computed(() => input.value?.year || 0)
const layerPrefix = computed(() => LAYER_PREFIX[layer.value] || '')
const PERIOD_PALACE_KEYS = { decadal: 'ziwei.periodPalace.decadal', yearly: 'ziwei.periodPalace.yearly', monthly: 'ziwei.periodPalace.monthly' }
const periodPalaceLabel = computed(() => (PERIOD_PALACE_KEYS[layer.value] ? t(PERIOD_PALACE_KEYS[layer.value]) : ''))
const layerData = computed(() => (layer.value === 'natal' || !horoscope.value ? null : horoscope.value[layer.value]))
const layerMutagenMap = computed(() => {
  const map = {}
  ;(layerData.value?.mutagen || []).forEach((star, i) => { map[star] = MUTAGENS[i] })
  return map
})

const layerInfo = computed(() => {
  const L = layerData.value
  if (!L) return null
  const titles = {
    decadal: () => t('ziwei.layer.decadal', { range: astrolabe.value.palaces[L.index].decadal.range.join('–') }),
    yearly: () => t('ziwei.layer.yearly', { year: target.value.getFullYear(), age: horoscope.value.age.nominalAge }),
    monthly: () => t('ziwei.layer.monthly', { year: target.value.getFullYear() }),
  }
  return { title: titles[layer.value](), ganzhi: `${L.heavenlyStem}${L.earthlyBranch}`, mutagens: L.mutagen || [] }
})

const flyIndexes = computed(() => (astrolabe.value && view.value === 'sihua' ? flyingTargets(astrolabe.value.palaces, selected.value) : []))

const palaceCells = computed(() => {
  const a = astrolabe.value
  if (!a) return []
  const related = relatedPalaceIndexes(selected.value)
  const modSet = new Set(modHighlight.value?.indexes || [])
  const modEffect = modHighlight.value?.effect || ''
  return a.palaces.map((palace, index) => {
    const marks = selfMutagenMarks(a.palaces, index)
    const toStar = (star, cls) => ({
      key: `${cls}-${star.name}`,
      name: [...star.name],
      cls,
      brightness: star.brightness || '',
      showBrightness: cls === 'major' || cls === 'minor',
      mutagen: cls === 'major' || cls === 'minor' ? star.mutagen : '',
      periodMutagen: cls === 'major' || cls === 'minor' ? layerMutagenMap.value[star.name] : '',
      marks: marks[star.name] || [],
    })
    const flowStars = layerData.value?.stars?.[index] || []
    let state = ''
    if (index === selected.value) state = 'sel'
    else if (view.value === 'sanhe' && (related.opposite === index || related.trines.includes(index))) state = 'rel'
    else if (view.value === 'sihua' && flyIndexes.value.includes(index)) state = 'hit'
    const periodPalace = layerData.value?.palaceNames?.[index]
    const [row, col] = GRID[palace.earthlyBranch]
    const canonicalName = palaceInsights.value?.byIndex?.[index]?.palace_key || pname(palace.name)
    return {
      index,
      palace,
      row,
      col,
      state,
      modHit: modSet.has(index) ? modEffect : '',
      dynActivated: dynamicActivatedSet.value.has(canonicalName),
      dynRepeated: dynamicRepeatedSet.value.has(canonicalName),
      periodName: periodPalace ? `${layerPrefix.value}${SHORT[periodPalace] || periodPalace[0]}` : '',
      flowAges: flowYearAges(birthYear.value, palace.earthlyBranch).join(','),
      smallAges: palace.ages.slice(0, 6).join(','),
      stars: [
        ...palace.majorStars.map((s) => toStar(s, 'major')),
        ...palace.minorStars.map((s) => toStar(s, 'minor')),
        ...palace.adjectiveStars.map((s) => toStar(s, 'adj')),
        ...flowStars.map((s) => toStar(s, 'flow')),
      ],
    }
  })
})

const centerInfo = computed(() => {
  const a = astrolabe.value
  const pillars = a.chineseDate.split(' ')
  const body = a.palaces.find((p) => p.isBodyPalace)
  return {
    yinyang: '甲丙戊庚壬'.includes(pillars[0][0]) ? '阳' : '阴', // i18n-ignore 计算用
    yinyangGender: t('ziwei.yinyangGender', { yy: t('甲丙戊庚壬'.includes(pillars[0][0]) ? 'ziwei.yang' : 'ziwei.yin'), gender: a.gender === '男' ? t('ziwei.male') : t('ziwei.female') }), // i18n-ignore iztro 性别值
    pillarChars: [...pillars.map((p) => p[0]), ...pillars.map((p) => p[1])],
    decades: [...a.palaces].sort((x, y) => x.decadal.range[0] - y.decadal.range[0]).slice(0, 8)
      .map((p) => ({ stem: p.heavenlyStem, branch: p.earthlyBranch, start: p.decadal.range[0] })),
    bodyPalace: body ? body.name : '—',
    natal: natalMutagens(a.palaces),
  }
})

const nowAge = computed(() => new Date().getFullYear() - birthYear.value + 1)
const decadalCells = computed(() => [...astrolabe.value.palaces]
  .map((p, index) => ({ p, index }))
  .sort((x, y) => x.p.decadal.range[0] - y.p.decadal.range[0])
  .map(({ p, index }) => ({
    index,
    start: p.decadal.range[0],
    end: p.decadal.range[1],
    ganzhi: `${p.heavenlyStem}${p.earthlyBranch}`,
    isNow: nowAge.value >= p.decadal.range[0] && nowAge.value <= p.decadal.range[1],
  })))

const yearCells = computed(() => {
  const a = astrolabe.value
  const [start, end] = a.palaces[horoscope.value.decadal.index].decadal.range
  const thisYear = new Date().getFullYear()
  const cells = []
  for (let age = start; age <= end; age += 1) {
    const year = birthYear.value + age - 1
    const yearly = a.horoscope(`${year}-7-1`, 6).yearly
    cells.push({ year, age, ganzhi: `${yearly.heavenlyStem}${yearly.earthlyBranch}`, isNow: year === thisYear })
  }
  return cells
})

const detail = computed(() => {
  const a = astrolabe.value
  const palace = a.palaces[selected.value]
  const related = relatedPalaceIndexes(selected.value)
  const plabel = (name) => ziweiLabel(pname(name), 'palace', locale.value)
  const sep = t('ziwei.listSep')
  const nameOf = (i) => t('ziwei.palaceWithBranch', { palace: plabel(a.palaces[i].name), branch: a.palaces[i].earthlyBranch })
  const targets = flyingTargets(a.palaces, selected.value)
  const star = (s) => ({ name: s.name, brightness: s.brightness || '', mutagen: s.mutagen || '' })
  return {
    title: `${plabel(palace.name)} · ${palace.heavenlyStem}${palace.earthlyBranch}${palace.isBodyPalace ? t('ziwei.bodyMark') : ''}`,
    periodName: layerData.value?.palaceNames?.[selected.value] || '',
    starGroups: [
      { label: t('ziwei.majorStars'), stars: palace.majorStars.map(star) },
      { label: t('ziwei.minorStars'), stars: palace.minorStars.map(star) },
    ],
    adjective: palace.adjectiveStars.map((s) => s.name).join(sep),
    stem: palace.heavenlyStem,
    flying: STEM_MUTAGENS[palace.heavenlyStem].map((s, k) => ({
      star: s,
      mutagen: MUTAGENS[k],
      where: targets[k] < 0 ? t('ziwei.notInChart') : targets[k] === selected.value ? t('ziwei.selfPalace') : plabel(a.palaces[targets[k]].name),
    })),
    ages: t('ziwei.agesValue', { from: palace.decadal.range[0], to: palace.decadal.range[1], flow: flowYearAges(birthYear.value, palace.earthlyBranch).join(sep), small: palace.ages.slice(0, 6).join(sep) }),
    gods: t('ziwei.godsValue', { cs: palace.changsheng12, bs: palace.boshi12, jq: palace.jiangqian12, sq: palace.suiqian12 }),
    related: t('ziwei.relatedValue', { opp: nameOf(related.opposite), a: nameOf(related.trines[0]), b: nameOf(related.trines[1]) }),
  }
})

function focusLayer() {
  selected.value = layer.value === 'natal'
    ? astrolabe.value.palaces.findIndex((p) => p.name === MING_NAME)
    : horoscope.value[layer.value].index
  modHighlight.value = null
}
function selectNatal() { layer.value = 'natal'; focusLayer() }
function selectDecadal(startAge) { setTarget(new Date(birthYear.value + startAge - 1, 6, 1)); layer.value = 'decadal'; focusLayer() }
function selectYear(year) { setTarget(new Date(year, 6, 1)); layer.value = 'yearly'; focusLayer() }
function selectMonth(month) { setTarget(new Date(month.date), { keepMonths: true }); layer.value = 'monthly'; focusLayer() }

function drawLines() {
  const board = boardRef.value
  if (!board || !astrolabe.value) return
  const box = board.getBoundingClientRect()
  lines.width = box.width
  lines.height = box.height
  const center = (i) => {
    const r = board.querySelector(`.zw-palace[data-i="${i}"]`)?.getBoundingClientRect()
    return r ? [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2] : [0, 0]
  }
  const s = center(selected.value)
  if (view.value === 'sanhe') {
    const { opposite, trines } = relatedPalaceIndexes(selected.value)
    const t1 = center(trines[0]); const t2 = center(trines[1]); const o = center(opposite)
    lines.points = { tri: `${s} ${t1} ${t2}`, opp: { x1: s[0], y1: s[1], x2: o[0], y2: o[1] } }
    lines.fly = null
    return
  }
  lines.points = null
  const sameTarget = (t) => flyIndexes.value.filter((x) => x === t)
  lines.fly = flyIndexes.value.map((t, k) => {
    if (t < 0 || t === selected.value) return null
    const e = center(t)
    const dx = e[0] - s[0]; const dy = e[1] - s[1]; const len = Math.hypot(dx, dy) || 1
    const ux = dx / len; const uy = dy / len
    const peers = sameTarget(t).length
    const rank = flyIndexes.value.slice(0, k).filter((x) => x === t).length
    const off = (rank - (peers - 1) / 2) * 16
    const x2 = e[0] - uy * off - ux * 22; const y2 = e[1] + ux * off - uy * 22
    return { k, mutagen: MUTAGENS[k], x1: s[0], y1: s[1], x2, y2, tx: x2 - uy * 9, ty: y2 + ux * 9 + 4 }
  }).filter(Boolean)
}

watch([palaceCells, view], () => nextTick(drawLines))
watch(() => [props.profile?.id, props.profile?.birth_date, props.profile?.adjusted_birth_date, props.profile?.gender], build)

let resizeTimer = null
const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawLines, 100) }
onMounted(() => { build(); window.addEventListener('resize', onResize) })
onUnmounted(() => { window.removeEventListener('resize', onResize); clearTimeout(resizeTimer) })
</script>

<style scoped>
.ziwei-panel {
  --zw-major: #8a3b12; --zw-minor: #2f4f7a; --zw-period: #b0602a;
  --zw-lu: #2e7d49; --zw-quan: #7c5cbf; --zw-ke: #1565c0; --zw-ji: #c0392b;
  --zw-card: var(--bg-card, #fff);
  display: grid; gap: 14px; margin-top: 12px; font-family: var(--font-serif);
}
[data-theme="dark"] .ziwei-panel {
  --zw-major: #f0a070; --zw-minor: #8fb4e8; --zw-period: #f0a060;
  --zw-lu: #5fc78a; --zw-quan: #b39cf0; --zw-ke: #6aa8f0; --zw-ji: #ff6b61;
}
.zw-state { padding: 32px 12px; text-align: center; color: var(--ink-muted); font-size: 14px; }
.zw-error { color: var(--zw-ji); }

/* 切换器固定单行，「当前：」说明另起一行 */
.zw-toolbar { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.zw-toolbar-top { width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.zw-seg { flex: none; display: inline-flex; flex-wrap: nowrap; padding: 3px; border-radius: 10px; background: var(--paper-soft); border: 1px solid var(--line); }
.zw-seg button { flex: none; white-space: nowrap; border: 0; background: none; padding: 5px 16px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 14px; color: var(--ink-muted); }
.zw-seg button[aria-pressed="true"] { background: var(--gold); color: var(--paper); font-weight: 600; }
.zw-highlight-bar { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; padding: 4px 10px; border-radius: 999px; background: var(--gold-dim); border: 1px solid var(--gold-border); color: var(--gold); }
.zw-highlight-bar button { border: 0; background: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; text-decoration: underline; }
.zw-layer-note { width: 100%; font-size: 13px; color: var(--ink-muted); display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
.zw-layer-note b { color: var(--zw-period); font-weight: 600; }
.zw-inline { display: inline-flex; align-items: center; gap: 1px; white-space: nowrap; }
.zw-gap { margin-right: 10px; }
.zw-inline small { font-size: 11px; color: var(--ink-dim); }

.zw-board-scroll { overflow-x: auto; }
.zw-board { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(4, minmax(178px, auto)); border: 1px solid var(--gold-border); background: var(--zw-card); min-width: 352px; }
.zw-palace { position: relative; border: 1px solid var(--line); padding: 4px 4px 3px; display: flex; flex-direction: column; gap: 3px; cursor: pointer; min-width: 0; text-align: left; background: transparent; font: inherit; color: inherit; transition: background .15s, box-shadow .15s; }
.zw-palace:hover { background: var(--gold-dim); }
.zw-palace.sel { background: var(--gold-dim); box-shadow: inset 0 0 0 2px var(--gold); }
.zw-palace.rel { box-shadow: inset 0 0 0 1px var(--gold-border); background: color-mix(in srgb, var(--gold-dim) 45%, transparent); }
.zw-palace.hit { box-shadow: inset 0 0 0 1px var(--gold-border); }
.zw-palace.dyn-repeated { box-shadow: inset 0 0 0 2px var(--gold); }
.zw-palace.mod-hit-pos { box-shadow: inset 0 0 0 2.5px var(--tone-ji) !important; background: color-mix(in srgb, var(--tone-ji) 11%, transparent) !important; }
.zw-palace.mod-hit-neg { box-shadow: inset 0 0 0 2.5px var(--tone-xiong) !important; background: color-mix(in srgb, var(--tone-xiong) 11%, transparent) !important; }

.zw-stars { display: flex; flex-wrap: wrap; gap: 4px 3px; align-items: flex-start; }
.st { display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 14px; }
.st .nm, .gz { display: flex; flex-direction: column; align-items: center; line-height: 1.08; }
.st.major .nm { font-size: 15px; font-weight: 700; color: var(--zw-major); }
.st.minor .nm { font-size: 14px; font-weight: 600; color: var(--zw-minor); }
.st.adj .nm { font-size: 11px; color: var(--ink-muted); }
.st.flow .nm { font-size: 11px; color: var(--zw-period); }
.st .br { font-size: 10px; color: var(--ink-dim); line-height: 1.2; min-height: 12px; }
.mu { display: inline-block; font-size: 10px; line-height: 14px; width: 14px; text-align: center; border-radius: 3px; color: var(--paper); font-weight: 700; font-style: normal; }
.mu.o { background: transparent; border: 1px solid currentColor; line-height: 12px; }
.mu-禄 { background: var(--zw-lu); } .mu-权 { background: var(--zw-quan); } .mu-科 { background: var(--zw-ke); } .mu-忌 { background: var(--zw-ji); }
.mu.o.mu-禄 { color: var(--zw-lu); background: transparent; } .mu.o.mu-权 { color: var(--zw-quan); background: transparent; }
.mu.o.mu-科 { color: var(--zw-ke); background: transparent; } .mu.o.mu-忌 { color: var(--zw-ji); background: transparent; }
.zi { font-size: 11px; line-height: 12px; font-weight: 700; font-style: normal; }
.c-禄 { color: var(--zw-lu); } .c-权 { color: var(--zw-quan); } .c-科 { color: var(--zw-ke); } .c-忌 { color: var(--zw-ji); }

.zw-ages { font-size: 9.5px; color: var(--ink-dim); line-height: 1.35; font-variant-numeric: tabular-nums; margin-top: auto; overflow-wrap: anywhere; }
.zw-foot { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 4px; align-items: end; font-size: 10px; color: var(--ink-muted); }
.gods { line-height: 1.3; }
.mid { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.range { font-variant-numeric: tabular-nums; color: var(--ink); font-size: 11px; }
.pname { font-size: 14px; color: var(--gold); font-weight: 700; white-space: nowrap; }
.right { display: flex; flex-direction: column; align-items: center; gap: 1px; }
.cs { font-size: 10px; color: var(--ink-muted); }
.gz { font-size: 14px; font-weight: 700; color: var(--ink); }
.tag { font-size: 10px; padding: 0 3px; border-radius: 3px; line-height: 15px; white-space: nowrap; }
.tag.body { background: var(--gold); color: var(--paper); }
.tag.pp { border: 1px solid var(--zw-period); color: var(--zw-period); }
.tag.dyn-hit { background: var(--gold-dim); color: var(--gold); font-weight: 600; }
.tag.dyn-rep { background: var(--gold); color: var(--paper); font-weight: 700; }

.zw-center { grid-column: 2 / 4; grid-row: 2 / 4; border: 1px solid var(--line); padding: 12px 14px; display: flex; flex-direction: column; gap: 7px; font-size: 12px; color: var(--ink-muted); min-width: 0; }
.zw-center h3 { margin: 0; font-size: 18px; color: var(--ink); font-weight: 600; display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
.zw-center h3 small { font-size: 13px; color: var(--ink-muted); font-weight: 500; }
.zw-center dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 0; }
.zw-center dt { color: var(--ink-dim); }
.zw-center dd { margin: 0; color: var(--ink); min-width: 0; }
.zw-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; }
.zw-pillars { display: grid; grid-template-columns: auto repeat(4, minmax(0, 1fr)); gap: 0 6px; align-items: center; }
.zw-pillars .lab { color: var(--ink-dim); grid-row: span 2; }
.zw-pillars b { font-size: 19px; text-align: center; font-weight: 700; line-height: 1.25; font-family: var(--font-ganzhi, var(--font-serif)); }
.zw-decades { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 0 2px; text-align: center; font-size: 12px; color: var(--ink); line-height: 1.35; font-variant-numeric: tabular-nums; }
.zw-decades small { font-size: 9.5px; color: var(--ink-dim); }

.zw-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.zw-lines .tri { stroke: var(--gold); stroke-width: 1.2; stroke-dasharray: 4 3; opacity: .45; fill: none; }
.zw-lines .fly { stroke-width: 1.6; fill: none; }
.zw-lines text { font-size: 12px; font-weight: 700; font-family: var(--font-serif); }
.s-禄 { stroke: var(--zw-lu); fill: var(--zw-lu); } .s-权 { stroke: var(--zw-quan); fill: var(--zw-quan); }
.s-科 { stroke: var(--zw-ke); fill: var(--zw-ke); } .s-忌 { stroke: var(--zw-ji); fill: var(--zw-ji); }
.s-禄 text, .s-权 text, .s-科 text, .s-忌 text { stroke: none; }
.f-禄 { fill: var(--zw-lu); } .f-权 { fill: var(--zw-quan); } .f-科 { fill: var(--zw-ke); } .f-忌 { fill: var(--zw-ji); }

.zw-strips { display: grid; border: 1px solid var(--line); border-radius: 12px; background: var(--zw-card); overflow: hidden; }
.strip { display: grid; grid-template-columns: 52px minmax(0, 1fr); border-top: 1px solid var(--line); }
.strip:first-child { border-top: 0; }
.strip .lab { display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 15px; background: var(--paper-soft); color: var(--ink); }
.strip .cells { display: flex; overflow-x: auto; scrollbar-width: thin; }
.cell { flex: 0 0 auto; min-width: 62px; padding: 7px 6px; border: 0; border-right: 1px solid var(--line); background: none; cursor: pointer; text-align: center; font: inherit; font-size: 12px; line-height: 1.45; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
.cell b { display: block; font-size: 14px; color: var(--ink); font-weight: 600; }
.cell[aria-pressed="true"] { background: var(--gold); color: var(--paper); }
.cell[aria-pressed="true"] b { color: var(--paper); }
.cell.now:not([aria-pressed="true"]) { box-shadow: inset 0 -2px 0 var(--gold); }
.cell:disabled { opacity: .4; cursor: default; }

/* 模块 A：宫位即时解读卡 */
.zw-detail { border: 1px solid var(--line); border-radius: 14px; padding: 16px; display: grid; gap: 12px; background: var(--zw-card); }
.zw-detail-head { display: grid; gap: 6px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
.zw-detail-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.zw-detail h4 { margin: 0; font-size: 17px; color: var(--gold); font-weight: 700; }
.zw-badge { font-size: 12px; font-weight: 700; color: var(--gold); background: var(--gold-dim); border: 1px solid var(--gold-border); padding: 2px 9px; border-radius: 999px; }
.zw-period-chip { font-size: 12px; color: var(--zw-period); background: color-mix(in srgb, var(--zw-period) 11%, transparent); border: 1px solid color-mix(in srgb, var(--zw-period) 35%, transparent); padding: 1px 8px; border-radius: 999px; }
.zw-major-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.zw-star-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600; color: var(--zw-major); background: var(--paper-soft); border: 1px solid var(--line); padding: 2px 9px; border-radius: 8px; }
.zw-star-pill small { font-size: 11px; color: var(--ink-dim); font-weight: 500; }
.zw-health-notice { font-size: 12.5px; line-height: 1.6; color: var(--ink); background: color-mix(in srgb, var(--tone-ping) 12%, transparent); border: 1px solid color-mix(in srgb, var(--tone-ping) 36%, transparent); border-radius: 10px; padding: 9px 12px; }
.zw-empty-box { background: var(--paper-soft); border: 1px dashed var(--line); border-radius: 12px; padding: 14px; display: grid; gap: 8px; }
.zw-empty-box strong { font-size: 14px; color: var(--ink); }
.zw-empty-box p { margin: 0; font-size: 13px; line-height: 1.65; color: var(--ink-muted); }
.zw-jump-btn { justify-self: start; border: 1px solid var(--gold-border); background: var(--gold-dim); color: var(--gold); font: inherit; font-size: 12.5px; font-weight: 600; padding: 5px 12px; border-radius: 8px; cursor: pointer; }

.zw-hit-list { display: grid; gap: 10px; }
.zw-hit-card { background: var(--paper-soft); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: grid; gap: 9px; }
.zw-hit-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.zw-hit-title-group { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.zw-star-tag { font-size: 11.5px; font-weight: 700; color: var(--zw-major); background: var(--bg-card, #fff); border: 1px solid var(--line); padding: 1px 7px; border-radius: 6px; }
.zw-hit-card h5 { margin: 0; font-size: 14.5px; color: var(--ink); font-weight: 700; }
.zw-hit-prose { margin: 0; font-size: 13.5px; line-height: 1.72; color: var(--ink); }
.zw-tier { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
.tier-strong { color: var(--tone-ji); background: color-mix(in srgb, var(--tone-ji) 13%, transparent); border: 1px solid color-mix(in srgb, var(--tone-ji) 35%, transparent); }
.tier-medium { color: var(--tone-ping); background: color-mix(in srgb, var(--tone-ping) 13%, transparent); border: 1px solid color-mix(in srgb, var(--tone-ping) 35%, transparent); }
.tier-weak { color: var(--tone-xiong); background: color-mix(in srgb, var(--tone-xiong) 12%, transparent); border: 1px solid color-mix(in srgb, var(--tone-xiong) 35%, transparent); }

.zw-mod-block { display: grid; gap: 6px; }
.zw-mod-label { font-size: 11.5px; color: var(--ink-dim); }
.zw-mod-row { display: flex; flex-wrap: wrap; gap: 6px; }
.zw-mod-chip { border-radius: 999px; padding: 3px 9px; font: inherit; font-size: 12px; cursor: pointer; transition: background .15s, border-color .15s; }
.zw-mod-chip.pos { color: var(--tone-ji); background: color-mix(in srgb, var(--tone-ji) 11%, transparent); border: 1px solid color-mix(in srgb, var(--tone-ji) 34%, transparent); }
.zw-mod-chip.pos:hover, .zw-mod-chip.pos.active { background: color-mix(in srgb, var(--tone-ji) 22%, transparent); border-color: var(--tone-ji); }
.zw-mod-chip.neg { color: var(--tone-xiong); background: color-mix(in srgb, var(--tone-xiong) 11%, transparent); border: 1px solid color-mix(in srgb, var(--tone-xiong) 34%, transparent); }
.zw-mod-chip.neg:hover, .zw-mod-chip.neg.active { background: color-mix(in srgb, var(--tone-xiong) 22%, transparent); border-color: var(--tone-xiong); }

.zw-engine-loading { font-size: 13px; color: var(--ink-dim); padding: 6px 0; }
.zw-drawer-wrap { border-top: 1px solid var(--line); padding-top: 10px; display: grid; gap: 10px; }
.zw-drawer-toggle { justify-self: start; border: 0; background: none; padding: 0; font: inherit; font-size: 13px; font-weight: 600; color: var(--gold); cursor: pointer; }
.zw-drawer-body { display: grid; gap: 12px; }
.zw-cond-group { display: grid; gap: 6px; font-size: 12.5px; line-height: 1.6; }
.zw-cond-line { padding: 7px 10px; border-radius: 8px; }
.zw-cond-line.pos { background: color-mix(in srgb, var(--tone-ji) 8%, var(--paper-soft)); }
.zw-cond-line.pos b { color: var(--tone-ji); }
.zw-cond-line.neg { background: color-mix(in srgb, var(--tone-xiong) 8%, var(--paper-soft)); }
.zw-cond-line.neg b { color: var(--tone-xiong); }
.zw-src-line { font-size: 12px; color: var(--ink-dim); }
.zw-struct-grid,
.zw-raw-params { display: grid; gap: 7px; padding-top: 8px; border-top: 1px dashed var(--line); }
.zw-raw-title { font-size: 12.5px; font-weight: 700; color: var(--ink-muted); }

.zw-detail .row { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; font-size: 13.5px; line-height: 1.65; color: var(--ink); }
.zw-detail .row > span:first-child { color: var(--ink-dim); font-size: 12.5px; }
.zw-detail .dim { color: var(--ink-dim); }
.zw-note { margin: 0; font-size: 12px; color: var(--ink-dim); line-height: 1.7; }

/* 手机：盘面 + 运限条压进一屏。宫内只留星曜、大限、宫名、干支，岁数与十二神放到宫位详情 */
@media (max-width: 560px) {
  .ziwei-panel { gap: 10px; margin-top: 8px; }
  .zw-toolbar { gap: 6px; }
  .zw-seg button { padding: 3px 12px; font-size: 13px; }
  .zw-layer-note { font-size: 11.5px; }
  .zw-hint { display: none; }
  .zw-board { grid-template-rows: repeat(4, minmax(92px, auto)); }
  .zw-palace { padding: 3px 3px 2px; gap: 1px; }
  .zw-stars { gap: 2px 1px; }
  .st { min-width: 13px; gap: 0; }
  .st.major .nm { font-size: 12.5px; }
  .st.minor .nm { font-size: 11.5px; }
  .st .br { font-size: 9px; min-height: 10px; line-height: 1.1; }
  .mu { font-size: 9px; line-height: 12px; width: 12px; }
  .mu.o { line-height: 10px; }
  .zi { font-size: 10px; line-height: 10px; }
  .st.adj, .zw-ages, .gods, .cs { display: none; }
  .zw-foot { margin-top: auto; gap: 0 2px; }
  .range { font-size: 10px; }
  .pname, .gz { font-size: 12px; }
  .gz { line-height: 1.05; }
  .tag { font-size: 9px; line-height: 13px; padding: 0 2px; }
  .zw-center { padding: 6px 8px; font-size: 10.5px; gap: 3px; }
  .zw-center h3 { font-size: 14px; gap: 6px; }
  .zw-center h3 small { font-size: 11px; }
  .zw-center dl { gap: 1px 8px; }
  .zw-pillars b { font-size: 14px; line-height: 1.15; }
  .zw-decades { display: none; }
  .zw-strips { border-radius: 10px; }
  .strip { grid-template-columns: 36px minmax(0, 1fr); }
  .strip .lab { font-size: 12px; }
  .cell { min-width: 50px; padding: 3px 4px; font-size: 10.5px; line-height: 1.25; }
  .cell b { font-size: 12.5px; }
  .zw-detail { padding: 12px; gap: 10px; }
  .zw-detail .row { grid-template-columns: 76px minmax(0, 1fr); font-size: 13px; }
}
/* 英文标签（Decade / Year / Month）比两字中文宽：缩字号、允许断行，不改格子宽度 */
:root[lang="en-US"] .strip .lab { font-size: 9.5px; letter-spacing: 0; white-space: nowrap; padding: 0 1px; }
@media (prefers-reduced-motion: reduce) { .zw-palace { transition: none; } }
</style>
