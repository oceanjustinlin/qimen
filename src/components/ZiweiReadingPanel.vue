<template>
  <section v-if="report" class="rpt-section zw-editorial" aria-live="polite">
    <div class="rpt-head">
      <span class="rpt-kicker">{{ t('ziwei.reading.sectionTitle') }}</span>
      <span v-if="locale === 'en-US'" class="rpt-src-note">{{ t('ziwei.reading.zhContentNote') }}</span>
    </div>

    <div class="rpt-tab-bar" role="tablist" :aria-label="t('ziwei.reading.topicBarLabel')">
      <button
        v-for="item in TOPICS"
        :key="item"
        type="button"
        role="tab"
        :class="['rpt-tab', { active: topic === item }]"
        :aria-selected="topic === item"
        @click="emit('update:topic', item)"
      >
        {{ t(`ziwei.reading.topics.${item}`) }}
      </button>
    </div>

    <!-- 细项覆盖（横排轻量清单，对齐八字五神条） -->
    <div v-if="dimFacets.length" class="zw-facet-strip">
      <div class="rpt-shen-line zw-facet-line">
        <span class="zw-strip-label">{{ t('ziwei.reading.facetsTitle') }}</span>
        <template v-for="df in dimFacets" :key="`${df.subcategory}.${df.facet}`">
          <button
            v-if="df.covered"
            type="button"
            :class="['zw-facet-item', 'is-covered', { active: activeFacetKey === `${df.subcategory}.${df.facet}` }]"
            @click="toggleFacet(`${df.subcategory}.${df.facet}`)"
          >
            {{ t(`ziwei.reading.facets.${df.facet}`) }}
          </button>
          <span
            v-else
            class="zw-facet-item is-uncovered"
            :title="t('ziwei.reading.facetUncovered')"
          >
            {{ t(`ziwei.reading.facets.${df.facet}`) }}
          </span>
        </template>
      </div>

      <div v-if="focusedFacet?.dominant" class="zw-facet-note">
        <p class="rpt-prose">
          <strong class="rpt-lead-w">{{ t(`ziwei.reading.facets.${focusedFacet.facet}`) }}　</strong>
          {{ conclusionText(focusedFacet.dominant.id) }}
          <button type="button" class="rpt-text-btn zw-inline-btn" @click="activeFacetKey = null">
            {{ t('ziwei.reading.facetFocusClear') }}
          </button>
        </p>
      </div>
    </div>

    <!-- L2 古籍格局（单列通栏书卷段，无双栏留白） -->
    <div v-if="report.patterns.length" class="rpt-sub">
      <div class="rpt-sub-head">
        <span class="rpt-kicker-sm">{{ t('ziwei.reading.patternsTitle') }}</span>
        <span class="rpt-src-note">{{ t('ziwei.reading.patternsSubtitle') }}</span>
      </div>
      <div v-for="pat in report.patterns" :key="pat.pattern_id" class="zw-pattern-entry">
        <p class="rpt-prose">
          <strong class="rpt-lead-w">{{ pat.name }}</strong>
          <span :class="['zw-state-text', patternToneClass(pat.status)]">
            {{ t(`ziwei.reading.patternStatus.${pat.status}`) }}
          </span>
          <button
            v-if="extractPalaceName(pat.anchor_palace)"
            type="button"
            class="rpt-text-btn zw-palace-ref"
            @click="emit('select-palace', extractPalaceName(pat.anchor_palace))"
          >
            {{ displayAnchor(pat.anchor_palace) }}
          </button>
        </p>
        <p class="rpt-prose">{{ pat.summary }}</p>
        <p v-if="pat.status === 'formed_unverified_breaks'" class="rpt-src-note">
          {{ t('ziwei.reading.patternUnverifiedNote') }}
          <template v-if="pat.evidence_ids.length"> · {{ formatSources(pat.evidence_ids) }}</template>
        </p>
        <p v-else-if="pat.status === 'broken' && pat.broken_by_paths.length" class="rpt-warn-line">
          {{ t('ziwei.reading.patternBrokenBy', { count: pat.broken_by_paths.length }) }}
        </p>
        <p v-else-if="pat.evidence_ids.length" class="rpt-src-note">
          {{ t('ziwei.reading.sourcesLabel') }}：{{ formatSources(pat.evidence_ids) }}
        </p>
      </div>
    </div>

    <!-- L4 槽位流式析要（完全对标八字「天机锦囊」单列书卷排版） -->
    <div v-for="slot in report.static_assessment.slots" :key="slot.slot" class="rpt-sub">
      <div class="rpt-sub-head">
        <div class="zw-slot-head-left">
          <span class="rpt-kicker-sm">{{ t(`ziwei.reading.slotNames.${slot.slot}`) }}</span>
          <span
            :class="['zw-state-text', `tone-${slot.strength}`]"
            :title="t('ziwei.reading.strength.tip')"
          >
            {{ t(`ziwei.reading.strength.${slot.strength}`) }}
          </span>
        </div>
        <button
          v-if="slot.dominant?.palace"
          type="button"
          class="rpt-text-btn zw-palace-ref"
          @click="emit('select-palace', slot.dominant.palace)"
        >
          {{ ziweiLabel(slot.dominant.palace, 'palace', locale) }}
        </button>
      </div>

      <template v-if="slot.dominant">
        <p class="rpt-prose">
          <strong class="rpt-lead-w">{{ conclusionTitle(slot.dominant.id) }}　</strong>
          {{ conclusionText(slot.dominant.id) }}
        </p>

        <div v-if="slot.dominant.applied_modifier_ids?.length" class="zw-mod-inline">
          <button
            v-for="modId in slot.dominant.applied_modifier_ids"
            :key="modId"
            type="button"
            :class="[
              'zw-mod-link',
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
        <p v-for="sup in slot.supporting" :key="sup.id" class="rpt-prose">
          <strong class="rpt-lead-w">{{ conclusionTitle(sup.id, sup.name) }}　</strong>
          {{ conclusionText(sup.id) }}
        </p>
      </template>

      <p v-if="slot.conflicts?.length" class="rpt-warn-line">
        {{ t('ziwei.reading.slotConflict', { pos: slot.supporting.length, neg: slot.pressure.length }) }}
      </p>

      <p v-for="pr in slot.pressure" :key="pr.id" class="rpt-warn-line">
        <strong>{{ t('ziwei.reading.slotPressureTitle') }} · {{ conclusionTitle(pr.id) }}（{{ ziweiLabel(pr.palace, 'palace', locale) }}）：</strong>
        {{ conclusionText(pr.id) }}
      </p>

      <div v-if="hasProvenance(slot)" class="zw-prov-wrap">
        <button type="button" class="rpt-text-btn zw-prov-btn" @click="toggleProvenance(slot.slot)">
          {{
            expandedSlots[slot.slot]
              ? t('ziwei.reading.slotHideProvenance')
              : t('ziwei.reading.slotShowProvenance', { count: slot.supporting.length + (slot.dominant?.evidence_ids?.length ? 1 : 0) })
          }}
        </button>

        <div v-if="expandedSlots[slot.slot]" class="zw-prov-list">
          <p v-if="slot.dominant?.evidence_ids?.length" class="rpt-src-note">
            {{ t('ziwei.reading.sourcesLabel') }}：{{ formatSources(slot.dominant.evidence_ids) }}
          </p>
          <p v-for="sup in slot.supporting" :key="sup.id" class="rpt-src-note zw-prov-row">
            <strong class="zw-prov-title">{{ conclusionTitle(sup.id, sup.name) }}</strong>
            <span>（{{ displayAnchor(sup.palace) }}）</span>
            <span v-if="sup.demoted_by" class="zw-demoted">· {{ t('ziwei.reading.demotedBy', { title: conclusionTitle(sup.demoted_by) }) }}</span>
            <span class="zw-prov-sep"> — </span>
            <span>{{ conclusionText(sup.id) }}</span>
          </p>
        </div>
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

function patternToneClass(status) {
  if (status === 'formed') return 'tone-strong'
  if (status === 'broken') return 'tone-weak'
  return 'tone-medium'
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
.zw-editorial {
  font-family: var(--font-serif);
}
.zw-facet-strip {
  margin-bottom: 6px;
}
.zw-facet-line {
  margin-top: 0;
}
.zw-strip-label {
  font-size: 11px;
  color: var(--ink-dim);
  margin-right: 4px;
}
.zw-facet-item {
  font: inherit;
  font-size: 13px;
  border: 0;
  background: transparent;
  padding: 0;
}
.zw-facet-item.is-covered {
  color: var(--ink);
  font-weight: 600;
  cursor: pointer;
  border-bottom: 1px dotted var(--gold-border);
}
.zw-facet-item.is-covered.active {
  color: var(--gold);
  border-bottom-color: var(--gold);
}
.zw-facet-item.is-uncovered {
  color: var(--ink-dim);
  opacity: 0.52;
}
.zw-facet-note {
  border-left: 2px solid var(--gold-border);
  padding: 2px 0 2px 12px;
  margin-bottom: 10px;
}
.zw-inline-btn {
  margin-left: 8px;
  font-size: 12px;
}
.zw-pattern-entry + .zw-pattern-entry {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}
.zw-slot-head-left {
  display: inline-flex;
  align-items: baseline;
  gap: 10px;
}
.zw-state-text {
  font-size: 12.5px;
  font-weight: 600;
  margin-left: 4px;
}
.tone-strong { color: var(--tone-ji); }
.tone-medium { color: var(--tone-ping); }
.tone-weak { color: var(--tone-xiong); }
.zw-palace-ref {
  font-size: 12.5px;
  margin-left: 6px;
}
.zw-mod-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-top: 6px;
}
.zw-mod-link {
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  padding: 1px 0;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: opacity 0.15s, border-color 0.15s;
}
.zw-mod-link.pos { color: var(--tone-ji); }
.zw-mod-link.neg { color: var(--tone-xiong); }
.zw-mod-link:hover,
.zw-mod-link.active {
  border-bottom-color: currentColor;
}
.zw-prov-wrap {
  margin-top: 8px;
}
.zw-prov-btn {
  font-size: 12px;
  color: var(--ink-muted);
}
.zw-prov-btn:hover {
  color: var(--gold);
}
.zw-prov-list {
  margin-top: 8px;
  border-left: 2px solid var(--line);
  padding: 2px 0 2px 12px;
  display: grid;
  gap: 5px;
}
.zw-prov-row {
  margin: 0;
}
.zw-prov-title {
  color: var(--ink);
  font-weight: 600;
}
.zw-demoted {
  color: var(--ink-muted);
}
</style>
