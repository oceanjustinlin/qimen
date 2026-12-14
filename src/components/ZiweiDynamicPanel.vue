<template>
  <section class="zw-dynamic-card" aria-live="polite">
    <header class="zw-dyn-head">
      <div class="zw-dyn-title">
        <span class="zw-badge">{{ t('ziwei.reading.badgeDynamic') }}</span>
        <h4>{{ t('ziwei.reading.dynamic.title') }} · {{ t(`ziwei.reading.topics.${topic}`) }}</h4>
      </div>
      <span class="zw-meta">{{ t('ziwei.reading.dynamic.hierarchyNote') }}</span>
    </header>

    <!-- 本命态引导入口 -->
    <div v-if="layer === 'natal' || !radar" class="zw-natal-cta">
      <strong>{{ t('ziwei.reading.dynamic.natalPromptTitle') }}</strong>
      <p>{{ t('ziwei.reading.dynamic.natalPromptDesc') }}</p>
      <button type="button" class="zw-cta-btn" @click="emit('jump-year', currentYear)">
        {{ t('ziwei.reading.dynamic.jumpCurrentYear', { year: currentYear }) }}
      </button>
    </div>

    <template v-else>
      <div v-if="layer === 'monthly'" class="zw-monthly-note">
        {{ t('ziwei.reading.dynamic.monthlyHint') }}
      </div>

      <!-- 层级标尺：大限重于流年双栏对比卡 -->
      <div class="zw-period-grid">
        <article v-if="radar.decadal_summary" class="zw-period-box primary">
          <div class="zw-row-between">
            <span class="zw-period-label decadal">{{ t('ziwei.reading.dynamic.decadalCardTitle') }}</span>
            <span class="zw-meta">
              {{ t('ziwei.reading.dynamic.countTag', { count: delta.activation_counts.decadal }) }}
            </span>
          </div>
          <div class="zw-period-main">
            {{
              t('ziwei.reading.dynamic.decadalCardDesc', {
                ganzhi: radar.decadal_summary.ganzhi,
                from: radar.decadal_summary.range?.[0] ?? '',
                to: radar.decadal_summary.range?.[1] ?? '',
                life: ziweiLabel(radar.decadal_summary.life_palace, 'palace', locale),
              })
            }}
          </div>
          <div class="zw-mu-line">
            <span class="zw-meta">{{ t('ziwei.reading.dynamic.periodMutagens') }}</span>
            <span v-for="m in radar.decadal_summary.mutagens" :key="m.mutagen" class="zw-mu-item">
              <i :class="['mu', 'mu-' + m.mutagen]">{{ m.mutagen }}</i>
              <span>{{ ziweiLabel(m.star, 'star', locale) }}</span>
            </span>
          </div>
        </article>

        <article v-if="radar.yearly_summary" class="zw-period-box secondary">
          <div class="zw-row-between">
            <span class="zw-period-label yearly">
              {{ t('ziwei.reading.dynamic.yearlyCardTitle', { year: radar.yearly_summary.year }) }}
            </span>
            <span class="zw-meta">
              {{ t('ziwei.reading.dynamic.countTag', { count: delta.activation_counts.yearly }) }}
            </span>
          </div>
          <div class="zw-period-main">
            {{
              t('ziwei.reading.dynamic.yearlyCardDesc', {
                ganzhi: radar.yearly_summary.ganzhi,
                life: ziweiLabel(radar.yearly_summary.life_palace, 'palace', locale),
              })
            }}
          </div>
          <div class="zw-mu-line">
            <span class="zw-meta">{{ t('ziwei.reading.dynamic.periodMutagens') }}</span>
            <span v-for="m in radar.yearly_summary.mutagens" :key="m.mutagen" class="zw-mu-item">
              <i :class="['mu', 'mu-' + m.mutagen]">{{ m.mutagen }}</i>
              <span>{{ ziweiLabel(m.star, 'star', locale) }}</span>
            </span>
          </div>
        </article>
      </div>

      <!-- 激活宫位芯片 + 双重引动标注 -->
      <div v-if="delta.activated_palaces.length" class="zw-dyn-block">
        <div class="zw-row-between">
          <span class="zw-subhead">
            {{
              t('ziwei.reading.dynamic.activatedHeading', {
                focus: ziweiLabel(radar.activation_set.focus_palace, 'palace', locale),
              })
            }}
          </span>
          <span v-if="!delta.repeated_focus_palaces.length" class="zw-meta">
            {{ t('ziwei.reading.dynamic.noRepeated') }}
          </span>
        </div>
        <div class="zw-chip-row">
          <button
            v-for="pal in delta.activated_palaces"
            :key="pal"
            type="button"
            :class="['zw-pal-chip', { repeated: repeatedSet.has(pal) }]"
            @click="emit('select-palace', pal)"
          >
            <span v-if="repeatedSet.has(pal)" class="zw-star-icon">★</span>
            <span>{{ ziweiLabel(pal, 'palace', locale) }}</span>
            <span v-if="repeatedSet.has(pal)" class="zw-rep-tag">
              {{ t('ziwei.reading.dynamic.repeatedBadge') }}
            </span>
          </button>
        </div>
      </div>

      <!-- 主题相关四化落点芯片 -->
      <div v-if="radar.mutagen_hit_items.length" class="zw-dyn-block">
        <span class="zw-subhead">{{ t('ziwei.reading.dynamic.mutagenHitsHeading') }}</span>
        <div class="zw-chip-row">
          <button
            v-for="hit in radar.mutagen_hit_items"
            :key="hit.label"
            type="button"
            class="zw-hit-chip"
            @click="emit('select-palace', hit.target_palace)"
          >
            <span :class="['zw-layer-pill', hit.period]">
              {{ t(`ziwei.reading.dynamic.layerTag.${hit.period}`) }}
            </span>
            <i :class="['mu', 'mu-' + hit.mutagen]">{{ hit.mutagen }}</i>
            <span>{{ ziweiLabel(hit.star, 'star', locale) }}</span>
            <span class="zw-meta">@ {{ ziweiLabel(hit.target_palace, 'palace', locale) }}</span>
          </button>
        </div>
      </div>

      <!-- 6 类激活连接明细列表（支持按大限 / 流年筛选） -->
      <div v-if="activations.length" class="zw-dyn-block">
        <div class="zw-filter-row">
          <button
            type="button"
            :class="['zw-filter-btn', { active: filter === 'all' }]"
            @click="filter = 'all'"
          >
            {{ t('ziwei.reading.dynamic.filterAll', { count: activations.length }) }}
          </button>
          <button
            type="button"
            :class="['zw-filter-btn', { active: filter === 'decadal' }]"
            @click="filter = 'decadal'"
          >
            {{ t('ziwei.reading.dynamic.filterDecadal', { count: decadalActsCount }) }}
          </button>
          <button
            type="button"
            :class="['zw-filter-btn', { active: filter === 'yearly' }]"
            @click="filter = 'yearly'"
          >
            {{ t('ziwei.reading.dynamic.filterYearly', { count: yearlyActsCount }) }}
          </button>
        </div>

        <div class="zw-act-list">
          <div v-for="act in visibleActivations" :key="act.activation_id" class="zw-act-row">
            <div class="zw-act-main">
              <span :class="['zw-layer-pill', act.period]">
                {{ t(`ziwei.reading.dynamic.layerTag.${act.period}`) }}
              </span>
              <span class="zw-rel-tag">
                {{ t(`ziwei.reading.dynamic.relationLabel.${act.relation}`) }}
              </span>
              <span class="zw-act-text">{{ formatActivation(act) }}</span>
            </div>
            <button
              v-if="act.target_palace"
              type="button"
              class="zw-link-btn"
              @click="emit('select-palace', act.target_palace)"
            >
              {{ t('ziwei.reading.jumpPalace', { palace: ziweiLabel(act.target_palace, 'palace', locale) }) }} →
            </button>
          </div>
        </div>

        <button
          v-if="filteredActivations.length > 4"
          type="button"
          class="zw-more-btn"
          @click="showAll = !showAll"
        >
          {{
            showAll
              ? t('ziwei.reading.dynamic.collapseActs')
              : t('ziwei.reading.dynamic.showAllActs', { count: filteredActivations.length })
          }}
        </button>
      </div>
      <div v-else class="zw-empty-act">
        {{ t('ziwei.reading.dynamic.noActivation') }}
      </div>

      <!-- 诚实边界条（limitations） -->
      <div v-if="delta.change === 'insufficient_evidence'" class="zw-boundary-box">
        <strong>{{ t('ziwei.reading.dynamic.boundaryTitle') }}：</strong>
        <span>{{ t('ziwei.reading.dynamic.boundaryText') }}</span>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ziweiLabel } from '../i18n/ziweiLabels.mjs'

const props = defineProps({
  radar: { type: Object, default: null },
  layer: { type: String, default: 'natal' },
  topic: { type: String, default: 'overall' },
  currentYear: { type: Number, default: () => new Date().getFullYear() },
})

const emit = defineEmits(['select-palace', 'jump-year'])
const { t, locale } = useI18n()

const filter = ref('all')
const showAll = ref(false)

watch(() => [props.topic, props.radar?.yearly_summary?.year], () => {
  filter.value = 'all'
  showAll.value = false
})

const delta = computed(() => props.radar?.state_delta?.deltas?.[0] || {
  change: 'unchanged',
  activated_palaces: [],
  repeated_focus_palaces: [],
  activation_counts: { decadal: 0, yearly: 0, repeated_focus: 0 },
  limitations: [],
})

const repeatedSet = computed(() => new Set(delta.value.repeated_focus_palaces || []))
const activations = computed(() => props.radar?.activation_set?.activations || [])
const decadalActsCount = computed(() => activations.value.filter((a) => a.period === 'decadal').length)
const yearlyActsCount = computed(() => activations.value.filter((a) => a.period === 'yearly').length)

const filteredActivations = computed(() => {
  if (filter.value === 'all') return activations.value
  return activations.value.filter((a) => a.period === filter.value || a.period === 'cross_period')
})

const visibleActivations = computed(() => (
  showAll.value ? filteredActivations.value : filteredActivations.value.slice(0, 4)
))

function formatActivation(act) {
  const layerName = t(`ziwei.reading.dynamic.layerTag.${act.period}`)
  const target = ziweiLabel(act.target_palace, 'palace', locale.value)
  const focus = ziweiLabel(act.focus_palace, 'palace', locale.value)
  if (act.relation === 'repeated_focus') {
    return t('ziwei.reading.dynamic.actText.repeatedFocus', { target })
  }
  if (act.relation === 'mutagen_hits') {
    return t('ziwei.reading.dynamic.actText.mutagenHit', {
      layer: layerName,
      mutagen: ziweiLabel(act.mutagen, 'mutagen', locale.value),
      target,
      star: ziweiLabel(act.star, 'star', locale.value),
    })
  }
  if (act.role_kind === 'period_topic_palace') {
    return t('ziwei.reading.dynamic.actText.topicOverlay', {
      layer: layerName,
      role: ziweiLabel(act.period_role, 'palace', locale.value),
      target,
    })
  }
  return t('ziwei.reading.dynamic.actText.lifeOverlay', {
    layer: layerName,
    target,
    focus,
    relation: t(`ziwei.reading.dynamic.relationLabel.${act.relation}`),
  })
}
</script>

<style scoped>
.zw-dynamic-card {
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px;
  background: var(--bg-card, #fff);
  display: grid;
  gap: 14px;
  font-family: var(--font-serif);
}
.zw-dyn-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}
.zw-dyn-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.zw-dyn-title h4 {
  margin: 0;
  font-size: 15px;
  color: var(--ink);
  font-weight: 700;
}
.zw-badge {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--gold);
  background: var(--gold-dim);
  border: 1px solid var(--gold-border);
  padding: 2px 9px;
  border-radius: 999px;
}
.zw-meta {
  font-size: 12px;
  color: var(--ink-dim);
}
.zw-natal-cta {
  background: var(--paper-soft);
  border: 1px dashed var(--line);
  border-radius: 12px;
  padding: 18px 14px;
  text-align: center;
  display: grid;
  justify-items: center;
  gap: 8px;
}
.zw-natal-cta strong {
  font-size: 14.5px;
  color: var(--ink);
}
.zw-natal-cta p {
  margin: 0;
  font-size: 13px;
  color: var(--ink-muted);
  max-width: 520px;
  line-height: 1.65;
}
.zw-cta-btn {
  margin-top: 4px;
  border: 1px solid var(--gold);
  background: var(--gold);
  color: var(--paper);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 16px;
  border-radius: 999px;
  cursor: pointer;
}
.zw-monthly-note {
  font-size: 12px;
  color: var(--ink-muted);
  background: var(--paper-soft);
  border-radius: 8px;
  padding: 7px 10px;
}
.zw-period-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.zw-period-box {
  background: var(--paper-soft);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
  display: grid;
  gap: 6px;
}
.zw-period-box.primary {
  border-color: var(--gold-border);
  border-left: 3.5px solid var(--gold);
}
.zw-period-box.secondary {
  border-left: 3.5px solid var(--zw-ke, #1565c0);
}
.zw-row-between {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}
.zw-period-label {
  font-size: 12.5px;
  font-weight: 700;
}
.zw-period-label.decadal { color: var(--gold); }
.zw-period-label.yearly { color: var(--zw-ke, #1565c0); }
.zw-period-main {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.5;
}
.zw-mu-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  font-size: 12px;
}
.zw-mu-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--ink);
}
.mu {
  display: inline-block;
  font-size: 10px;
  line-height: 14px;
  width: 14px;
  text-align: center;
  border-radius: 3px;
  color: var(--paper);
  font-weight: 700;
  font-style: normal;
}
.mu-禄 { background: var(--zw-lu, #2e7d49); }
.mu-权 { background: var(--zw-quan, #7c5cbf); }
.mu-科 { background: var(--zw-ke, #1565c0); }
.mu-忌 { background: var(--zw-ji, #c0392b); }

.zw-dyn-block {
  display: grid;
  gap: 8px;
}
.zw-subhead {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-muted);
}
.zw-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.zw-pal-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--paper-soft);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.zw-pal-chip.repeated {
  background: var(--gold);
  border-color: var(--gold);
  color: var(--paper);
}
.zw-rep-tag {
  font-size: 10.5px;
  opacity: .92;
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 18%, transparent);
}
.zw-hit-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--paper-soft);
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.zw-layer-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
}
.zw-layer-pill.decadal {
  color: var(--gold);
  background: var(--gold-dim);
}
.zw-layer-pill.yearly {
  color: var(--zw-ke, #1565c0);
  background: color-mix(in srgb, var(--zw-ke, #1565c0) 14%, transparent);
}
.zw-layer-pill.cross_period {
  color: var(--paper);
  background: var(--gold);
}
.zw-filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.zw-filter-btn {
  border: 1px solid var(--line);
  background: var(--paper-soft);
  color: var(--ink-muted);
  font: inherit;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  cursor: pointer;
}
.zw-filter-btn.active {
  background: var(--gold);
  border-color: var(--gold);
  color: var(--paper);
  font-weight: 600;
}
.zw-act-list {
  background: var(--paper-soft);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 4px 12px;
}
.zw-act-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 8px 0;
  border-top: 1px solid var(--line);
  font-size: 12.5px;
}
.zw-act-row:first-child {
  border-top: 0;
}
.zw-act-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--ink);
  line-height: 1.5;
}
.zw-rel-tag {
  font-size: 11px;
  color: var(--ink-muted);
  background: var(--bg-card, #fff);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 0 5px;
}
.zw-link-btn {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  font-size: 11.5px;
  color: var(--gold);
  cursor: pointer;
  white-space: nowrap;
}
.zw-more-btn {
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
.zw-empty-act {
  font-size: 13px;
  color: var(--ink-muted);
  background: var(--paper-soft);
  border-radius: 10px;
  padding: 12px;
}
.zw-boundary-box {
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink-muted);
  background: color-mix(in srgb, var(--tone-ping) 10%, var(--bg-card, #fff));
  border: 1px solid color-mix(in srgb, var(--tone-ping) 32%, transparent);
  border-radius: 10px;
  padding: 10px 12px;
}
.zw-boundary-box strong {
  color: var(--ink);
}

@media (max-width: 720px) {
  .zw-period-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 560px) {
  .zw-dynamic-card {
    padding: 12px;
    gap: 12px;
  }
}
</style>
