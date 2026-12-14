<template>
  <section v-if="report" class="zw-reading-card" aria-live="polite">
    <header class="zw-section-head">
      <div class="zw-head-title">
        <span class="zw-badge">{{ t('ziwei.reading.badgeTopic') }}</span>
        <span class="zw-head-sub">{{ t('ziwei.reading.zeroLlmNote') }}</span>
      </div>
      <div class="zw-seg zw-topic-seg" role="tablist" :aria-label="t('ziwei.reading.topicBarLabel')">
        <button
          v-for="item in TOPICS"
          :key="item"
          type="button"
          role="tab"
          :aria-selected="topic === item"
          :aria-pressed="topic === item"
          @click="emit('update:topic', item)"
        >
          {{ t(`ziwei.reading.topics.${item}`) }}
        </button>
      </div>
    </header>

    <div v-if="locale === 'en-US'" class="zw-lang-note">
      {{ t('ziwei.reading.zhContentNote') }}
    </div>

    <!-- L2 古籍格局栏 -->
    <div v-if="report.patterns.length" class="zw-block">
      <div class="zw-block-head">
        <h4>{{ t('ziwei.reading.patternsTitle') }}</h4>
        <span class="zw-meta">{{ t('ziwei.reading.patternsSubtitle') }}</span>
      </div>
      <div class="zw-pattern-grid">
        <article v-for="pat in report.patterns" :key="pat.pattern_id" class="zw-subcard zw-pattern-card">
          <div class="zw-row-between">
            <div class="zw-pattern-name">
              <strong>{{ pat.name }}</strong>
              <span :class="['zw-tier', patternTierClass(pat.status)]">
                {{ t(`ziwei.reading.patternStatus.${pat.status}`) }}
              </span>
            </div>
            <button
              v-if="extractPalaceName(pat.anchor_palace)"
              type="button"
              class="zw-link-btn"
              @click="emit('select-palace', extractPalaceName(pat.anchor_palace))"
            >
              {{ t('ziwei.reading.patternAnchor', { palace: displayAnchor(pat.anchor_palace) }) }}
            </button>
            <span v-else class="zw-meta">{{ t('ziwei.reading.patternAnchor', { palace: pat.anchor_palace }) }}</span>
          </div>
          <p class="zw-prose">{{ pat.summary }}</p>
          <p v-if="pat.status === 'formed_unverified_breaks'" class="zw-warn-line">
            {{ t('ziwei.reading.patternUnverifiedNote') }}
          </p>
          <p v-else-if="pat.status === 'broken' && pat.broken_by_paths.length" class="zw-danger-line">
            {{ t('ziwei.reading.patternBrokenBy', { count: pat.broken_by_paths.length }) }}
          </p>
          <div v-if="pat.evidence_ids.length" class="zw-sources-line">
            {{ t('ziwei.reading.sourcesLabel') }}：{{ formatSources(pat.evidence_ids) }}
          </div>
        </article>
      </div>
    </div>

    <!-- L4 细分内容维度矩阵（专题页展示） -->
    <div v-if="dimFacets.length" class="zw-block">
      <div class="zw-block-head">
        <h4>{{ t('ziwei.reading.facetsTitle') }}</h4>
        <span class="zw-meta">
          {{
            t('ziwei.reading.facetsSummary', {
              covered: report.static_assessment.coverage.facets_covered,
              total: report.static_assessment.coverage.facets_total,
              starInPalace: report.static_assessment.coverage.star_in_palace_count,
            })
          }}
        </span>
      </div>
      <div class="zw-facet-grid">
        <template v-for="df in dimFacets" :key="`${df.subcategory}.${df.facet}`">
          <button
            v-if="df.covered"
            type="button"
            :class="['zw-facet-chip', 'covered', { active: activeFacetKey === `${df.subcategory}.${df.facet}` }]"
            @click="toggleFacet(`${df.subcategory}.${df.facet}`)"
          >
            <span class="zw-dot" />
            <span class="zw-facet-main">
              <b>{{ t(`ziwei.reading.facets.${df.facet}`) }}</b>
              <small>{{ t(`ziwei.reading.subcategories.${df.subcategory}`) }}</small>
            </span>
          </button>
          <div v-else class="zw-facet-chip uncovered" :title="t('ziwei.reading.facetUncovered')">
            <span class="zw-dot-empty" />
            <span class="zw-facet-main">
              <b>{{ t(`ziwei.reading.facets.${df.facet}`) }}</b>
              <small>{{ t('ziwei.reading.facetUncovered') }}</small>
            </span>
          </div>
        </template>
      </div>

      <div v-if="focusedFacet" class="zw-facet-focus">
        <div class="zw-row-between">
          <strong>
            {{
              t('ziwei.reading.facetFocusTitle', {
                sub: t(`ziwei.reading.subcategories.${focusedFacet.subcategory}`),
                facet: t(`ziwei.reading.facets.${focusedFacet.facet}`),
              })
            }}
          </strong>
          <button type="button" class="zw-link-btn" @click="activeFacetKey = null">
            {{ t('ziwei.reading.facetFocusClear') }}
          </button>
        </div>
        <p v-if="focusedFacet.dominant" class="zw-prose">
          {{ conclusionText(focusedFacet.dominant.id) }}
        </p>
      </div>
    </div>

    <!-- L4 答案槽位综合判断 -->
    <div class="zw-block">
      <div class="zw-block-head">
        <h4>{{ t('ziwei.reading.slotsTitle') }}</h4>
        <span class="zw-meta">{{ t('ziwei.reading.slotsSubtitle') }}</span>
      </div>
      <div class="zw-slot-grid">
        <article v-for="slot in report.static_assessment.slots" :key="slot.slot" class="zw-subcard zw-slot-card">
          <div class="zw-row-between">
            <span class="zw-slot-name">{{ t(`ziwei.reading.slotNames.${slot.slot}`) }}</span>
            <span
              :class="['zw-tier', `tier-${slot.strength}`]"
              :title="t('ziwei.reading.strength.tip')"
            >
              {{ t(`ziwei.reading.strength.${slot.strength}`) }}
            </span>
          </div>

          <template v-if="slot.dominant">
            <div class="zw-row-between zw-dom-head">
              <strong class="zw-dom-title">{{ conclusionTitle(slot.dominant.id) }}</strong>
              <button
                v-if="slot.dominant.palace"
                type="button"
                class="zw-palace-jump"
                @click="emit('select-palace', slot.dominant.palace)"
              >
                {{ t('ziwei.reading.jumpPalace', { palace: ziweiLabel(slot.dominant.palace, 'palace', locale) }) }} →
              </button>
            </div>
            <p class="zw-prose">{{ conclusionText(slot.dominant.id) }}</p>

            <div v-if="slot.dominant.applied_modifier_ids?.length" class="zw-mod-row">
              <button
                v-for="modId in slot.dominant.applied_modifier_ids"
                :key="modId"
                type="button"
                :class="[
                  'zw-mod-chip',
                  modifierEffect(slot.dominant.id, modId) === 'strengthen' ? 'pos' : 'neg',
                  { active: activeHighlightKey === `${slot.dominant.palace}::${modId}` },
                ]"
                :title="modifierNote(slot.dominant.id, modId)"
                @click="onModifierClick(slot.dominant.palace, modId, modifierEffect(slot.dominant.id, modId))"
              >
                {{ modifierEffect(slot.dominant.id, modId) === 'strengthen' ? '▲' : '▼' }}
                {{ modifierDisplayLabel(modId, slot.dominant.palace) }}
              </button>
            </div>
          </template>

          <template v-else>
            <div class="zw-meta">{{ t('ziwei.reading.slotSupportingOnly') }}</div>
            <div class="zw-sup-inline-list">
              <div v-for="sup in slot.supporting" :key="sup.id" class="zw-sup-inline">
                <div class="zw-row-between">
                  <strong>{{ conclusionTitle(sup.id, sup.name) }}</strong>
                  <span class="zw-meta">{{ displayAnchor(sup.palace) }}</span>
                </div>
                <p class="zw-prose-sm">{{ conclusionText(sup.id) }}</p>
              </div>
            </div>
          </template>

          <div v-if="slot.conflicts?.length" class="zw-conflict-box">
            {{
              t('ziwei.reading.slotConflict', {
                pos: slot.supporting.length,
                neg: slot.pressure.length,
              })
            }}
          </div>

          <div v-if="slot.pressure?.length" class="zw-pressure-box">
            <div class="zw-pressure-title">
              {{ t('ziwei.reading.slotPressureTitle', { count: slot.pressure.length }) }}
            </div>
            <div v-for="pr in slot.pressure" :key="pr.id" class="zw-pressure-item">
              <b>{{ conclusionTitle(pr.id) }}（{{ ziweiLabel(pr.palace, 'palace', locale) }}）</b>：{{ conclusionText(pr.id) }}
            </div>
          </div>

          <div v-if="hasProvenance(slot)" class="zw-prov-wrap">
            <button
              type="button"
              class="zw-prov-toggle"
              @click="toggleProvenance(slot.slot)"
            >
              {{
                expandedSlots[slot.slot]
                  ? `▾ ${t('ziwei.reading.slotHideProvenance')}`
                  : `▸ ${t('ziwei.reading.slotShowProvenance', { count: slot.supporting.length + slot.pressure.length })}`
              }}
            </button>

            <div v-if="expandedSlots[slot.slot]" class="zw-prov-body">
              <div v-if="slot.dominant?.evidence_ids?.length" class="zw-sources-line">
                {{ t('ziwei.reading.sourcesLabel') }}：{{ formatSources(slot.dominant.evidence_ids) }}
              </div>
              <div v-for="sup in slot.supporting" :key="sup.id" class="zw-prov-item">
                <div class="zw-row-between">
                  <span>
                    <b>{{ conclusionTitle(sup.id, sup.name) }}</b>
                    <span class="zw-meta">（{{ displayAnchor(sup.palace) }}）</span>
                  </span>
                  <span v-if="sup.demoted_by" class="zw-demoted-tag">
                    {{ t('ziwei.reading.demotedBy', { title: conclusionTitle(sup.demoted_by) }) }}
                  </span>
                  <span v-else :class="['zw-tier-xs', `tier-${sup.strength}`]">
                    {{ t(`ziwei.reading.strength.${sup.strength}`) }}
                  </span>
                </div>
                <p class="zw-prose-xs">{{ conclusionText(sup.id) }}</p>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ziweiLabel } from '../i18n/ziweiLabels.mjs'
import { formatSourceCitation, prepareKnowledgeBundle } from '../utils/ziweiRuntimeEngine.mjs'

const TOPICS = ['overall', 'career', 'wealth', 'relationship']

const props = defineProps({
  report: { type: Object, default: null },
  bundle: { type: Object, default: null },
  palaceInsights: { type: Object, default: null },
  topic: { type: String, default: 'overall' },
  activeHighlightKey: { type: String, default: '' },
})

const emit = defineEmits(['update:topic', 'select-palace', 'highlight-modifier'])
const { t, locale } = useI18n()

const activeFacetKey = ref(null)
const expandedSlots = reactive({})

watch(() => props.topic, () => {
  activeFacetKey.value = null
  Object.keys(expandedSlots).forEach((k) => { delete expandedSlots[k] })
})

const kb = computed(() => (props.bundle ? prepareKnowledgeBundle(props.bundle) : null))

const conclusionById = computed(() => {
  const map = new Map()
  ;(props.report?.conclusions || []).forEach((c) => map.set(c.proposition_id, c))
  return map
})

const dimFacets = computed(() => props.report?.dimension_coverage?.facets || [])

const focusedFacet = computed(() => {
  if (!activeFacetKey.value || !props.report?.static_assessment?.facets) return null
  const [sub, fac] = activeFacetKey.value.split('.')
  return props.report.static_assessment.facets.find((f) => f.subcategory === sub && f.facet === fac) || null
})

function toggleFacet(key) {
  activeFacetKey.value = activeFacetKey.value === key ? null : key
}

function toggleProvenance(slotName) {
  expandedSlots[slotName] = !expandedSlots[slotName]
}

function hasProvenance(slot) {
  return Boolean(
    (slot.supporting && slot.supporting.length)
    || (slot.dominant?.evidence_ids && slot.dominant.evidence_ids.length),
  )
}

function patternTierClass(status) {
  if (status === 'formed') return 'tier-strong'
  if (status === 'broken') return 'tier-weak'
  return 'tier-medium'
}

// i18n-ignore-start 锚点宫位名解析（剥离“(身宫)”括号后缀）
function extractPalaceName(anchorLabel) {
  if (!anchorLabel || anchorLabel === '全盘') return ''
  return String(anchorLabel).replace(/\(身宫\)$/, '')
}
// i18n-ignore-end

function displayAnchor(anchorLabel) {
  const raw = extractPalaceName(anchorLabel)
  if (!raw) return anchorLabel
  const translated = ziweiLabel(raw, 'palace', locale.value)
  if (anchorLabel !== raw) return `${translated}${t('ziwei.bodyMark')}`
  return translated
}

function conclusionTitle(id, fallback = '') {
  const prop = kb.value?.propositionById.get(id)
  if (prop?.title) return prop.title
  const pat = kb.value?.patternById.get(id)
  if (pat?.name) return pat.name
  return fallback || id
}

function conclusionText(id) {
  const c = conclusionById.value.get(id)
  if (c?.text) return c.text
  const prop = kb.value?.propositionById.get(id)
  if (prop?.claim?.tendency) return prop.claim.tendency
  const pat = kb.value?.patternById.get(id)
  if (pat?.summary) return pat.summary
  return ''
}

function modifierEffect(propositionId, modifierId) {
  const c = conclusionById.value.get(propositionId)
  const hit = c?.applied_modifiers?.find((m) => m.modifier_id === modifierId)
  if (hit?.effect) return hit.effect
  const prop = kb.value?.propositionById.get(propositionId)
  return prop?.modifiers?.find((m) => m.id === modifierId)?.effect || 'weaken'
}

function modifierNote(propositionId, modifierId) {
  const prop = kb.value?.propositionById.get(propositionId)
  return prop?.modifiers?.find((m) => m.id === modifierId)?.note || ''
}

function modifierDisplayLabel(modifierId, palaceName) {
  const suffix = String(modifierId || '').split('.').pop()
  if (suffix === 'jia-malefic' || suffix === 'jia-auspicious') {
    const jia = props.palaceInsights?.byPalace?.[palaceName]?.jia
    const pairId = jia?.pairs?.[0]?.pair_id
    if (pairId) {
      const key = `ziwei.reading.jiaPair.${pairId}`
      const translated = t(key)
      if (translated !== key) return translated
    }
  }
  const key = `ziwei.reading.modifierLabel.${suffix}`
  const translated = t(key)
  return translated !== key ? translated : t('ziwei.reading.modifierLabel.default')
}

function onModifierClick(palaceName, modifierId, effect) {
  const insight = props.palaceInsights?.byPalace?.[palaceName]
  let indexes = insight ? [insight.index] : []
  if (insight) {
    const matchedHit = insight.hits
      .flatMap((h) => h.applied_modifiers)
      .find((m) => m.modifier_id === modifierId)
    if (matchedHit?.highlight_palace_indexes?.length) {
      indexes = matchedHit.highlight_palace_indexes
    }
  }
  emit('highlight-modifier', {
    key: `${palaceName}::${modifierId}`,
    palaceName,
    label: modifierDisplayLabel(modifierId, palaceName),
    effect,
    indexes,
  })
}

function formatSources(ids) {
  if (!props.bundle || !Array.isArray(ids)) return ''
  const sep = t('ziwei.listSep')
  return ids
    .map((id) => formatSourceCitation(id, props.bundle))
    .filter(Boolean)
    .map((src) => (src.page
      ? t('ziwei.reading.sourceCitation', { book: src.book, page: src.page, title: src.title })
      : t('ziwei.reading.sourceCitationNoPage', { book: src.book, title: src.title })))
    .join(sep)
}
</script>

<style scoped>
.zw-reading-card {
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px;
  background: var(--bg-card, #fff);
  display: grid;
  gap: 16px;
  font-family: var(--font-serif);
}
.zw-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.zw-head-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.zw-badge {
  font-size: 13px;
  font-weight: 700;
  color: var(--gold);
  background: var(--gold-dim);
  border: 1px solid var(--gold-border);
  padding: 2px 9px;
  border-radius: 999px;
}
.zw-head-sub {
  font-size: 12px;
  color: var(--ink-dim);
}
.zw-topic-seg {
  display: inline-flex;
  flex-wrap: nowrap;
  overflow-x: auto;
  max-width: 100%;
  padding: 3px;
  border-radius: 10px;
  background: var(--paper-soft);
  border: 1px solid var(--line);
}
.zw-topic-seg button {
  flex: none;
  white-space: nowrap;
  border: 0;
  background: none;
  padding: 5px 14px;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 13.5px;
  color: var(--ink-muted);
}
.zw-topic-seg button[aria-pressed="true"] {
  background: var(--gold);
  color: var(--paper);
  font-weight: 600;
}
.zw-lang-note {
  font-size: 12px;
  color: var(--ink-dim);
  background: var(--paper-soft);
  border: 1px dashed var(--line);
  border-radius: 8px;
  padding: 6px 10px;
}
.zw-block {
  display: grid;
  gap: 10px;
}
.zw-block-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.zw-block-head h4 {
  margin: 0;
  font-size: 14.5px;
  color: var(--gold);
  font-weight: 700;
}
.zw-meta {
  font-size: 12px;
  color: var(--ink-dim);
}
.zw-subcard {
  background: var(--paper-soft);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
  display: grid;
  gap: 8px;
}
.zw-row-between {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}
.zw-pattern-grid,
.zw-slot-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.zw-pattern-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 14.5px;
  color: var(--ink);
}
.zw-prose {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink);
}
.zw-prose-sm {
  margin: 4px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-muted);
}
.zw-prose-xs {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink-muted);
}
.zw-warn-line {
  margin: 0;
  font-size: 12px;
  color: var(--tone-ping);
}
.zw-danger-line {
  margin: 0;
  font-size: 12px;
  color: var(--tone-xiong);
}
.zw-sources-line {
  font-size: 11.5px;
  color: var(--ink-dim);
  line-height: 1.5;
}
.zw-tier {
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.zw-tier-xs {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
}
.tier-strong {
  color: var(--tone-ji);
  background: color-mix(in srgb, var(--tone-ji) 13%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone-ji) 35%, transparent);
}
.tier-medium {
  color: var(--tone-ping);
  background: color-mix(in srgb, var(--tone-ping) 13%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone-ping) 35%, transparent);
}
.tier-weak {
  color: var(--tone-xiong);
  background: color-mix(in srgb, var(--tone-xiong) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone-xiong) 35%, transparent);
}
.zw-facet-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.zw-facet-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border-radius: 10px;
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  transition: border-color .15s, background .15s;
}
.zw-facet-chip.covered {
  cursor: pointer;
  background: color-mix(in srgb, var(--tone-ji) 9%, var(--bg-card, #fff));
  border: 1px solid color-mix(in srgb, var(--tone-ji) 30%, var(--line));
  color: var(--ink);
}
.zw-facet-chip.covered.active {
  background: var(--gold);
  border-color: var(--gold);
  color: var(--paper);
}
.zw-facet-chip.covered.active small {
  color: var(--paper);
  opacity: .88;
}
.zw-facet-chip.uncovered {
  background: var(--paper-soft);
  border: 1px dashed var(--line);
  color: var(--ink-dim);
  opacity: .72;
}
.zw-facet-main {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.zw-facet-main small {
  font-size: 11px;
  color: var(--ink-dim);
}
.zw-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--tone-ji);
  flex: none;
}
.zw-facet-chip.covered.active .zw-dot {
  background: var(--paper);
}
.zw-dot-empty {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid var(--ink-dim);
  flex: none;
}
.zw-facet-focus {
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--gold-dim) 70%, var(--bg-card, #fff));
  border: 1px solid var(--gold-border);
  display: grid;
  gap: 6px;
  font-size: 13px;
}
.zw-slot-card {
  align-content: start;
}
.zw-slot-name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-muted);
}
.zw-dom-title {
  font-size: 14px;
  color: var(--ink);
  line-height: 1.45;
}
.zw-palace-jump {
  border: 1px solid var(--gold-border);
  background: var(--gold-dim);
  color: var(--gold);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.zw-link-btn {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  font-size: 12px;
  color: var(--gold);
  cursor: pointer;
  text-decoration: underline;
  text-decoration-style: dotted;
}
.zw-mod-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.zw-mod-chip {
  border-radius: 999px;
  padding: 3px 9px;
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: background .15s, border-color .15s;
}
.zw-mod-chip.pos {
  color: var(--tone-ji);
  background: color-mix(in srgb, var(--tone-ji) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone-ji) 34%, transparent);
}
.zw-mod-chip.pos:hover,
.zw-mod-chip.pos.active {
  background: color-mix(in srgb, var(--tone-ji) 22%, transparent);
  border-color: var(--tone-ji);
}
.zw-mod-chip.neg {
  color: var(--tone-xiong);
  background: color-mix(in srgb, var(--tone-xiong) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone-xiong) 34%, transparent);
}
.zw-mod-chip.neg:hover,
.zw-mod-chip.neg.active {
  background: color-mix(in srgb, var(--tone-xiong) 22%, transparent);
  border-color: var(--tone-xiong);
}
.zw-sup-inline-list {
  display: grid;
  gap: 8px;
}
.zw-sup-inline {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--bg-card, #fff);
  border: 1px solid var(--line);
}
.zw-conflict-box {
  font-size: 12px;
  color: var(--tone-ping);
  background: color-mix(in srgb, var(--tone-ping) 11%, var(--bg-card, #fff));
  border: 1px solid color-mix(in srgb, var(--tone-ping) 35%, transparent);
  border-radius: 8px;
  padding: 7px 10px;
}
.zw-pressure-box {
  font-size: 12px;
  background: color-mix(in srgb, var(--tone-xiong) 8%, var(--bg-card, #fff));
  border: 1px solid color-mix(in srgb, var(--tone-xiong) 28%, transparent);
  border-radius: 8px;
  padding: 8px 10px;
  display: grid;
  gap: 4px;
}
.zw-pressure-title {
  font-weight: 700;
  color: var(--tone-xiong);
}
.zw-pressure-item {
  color: var(--ink);
  line-height: 1.55;
}
.zw-prov-wrap {
  padding-top: 8px;
  border-top: 1px solid var(--line);
  display: grid;
  gap: 8px;
}
.zw-prov-toggle {
  justify-self: start;
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--gold);
  cursor: pointer;
}
.zw-prov-body {
  display: grid;
  gap: 6px;
}
.zw-prov-item {
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--bg-card, #fff);
  border: 1px solid var(--line);
  font-size: 12px;
}
.zw-demoted-tag {
  font-size: 10.5px;
  color: var(--ink-dim);
  background: var(--paper-soft);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 1px 6px;
}

@media (max-width: 720px) {
  .zw-pattern-grid,
  .zw-slot-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 560px) {
  .zw-reading-card {
    padding: 12px;
    gap: 12px;
  }
  .zw-topic-seg button {
    padding: 4px 11px;
    font-size: 12.5px;
  }
  .zw-facet-grid {
    display: grid;
    grid-template-columns: 1fr;
  }
}
</style>
