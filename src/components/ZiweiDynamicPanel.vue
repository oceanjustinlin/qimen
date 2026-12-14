<template>
  <section class="rpt-section zw-dyn-editorial" aria-live="polite">
    <div class="rpt-head">
      <span class="rpt-kicker">{{ t('ziwei.reading.dynamic.title') }} · {{ t(`ziwei.reading.topics.${topic}`) }}</span>
      <span class="rpt-src-note">{{ t('ziwei.reading.dynamic.hierarchyNote') }}</span>
    </div>

    <!-- 本命态极简引导行 -->
    <p v-if="layer === 'natal' || !radar" class="rpt-prose">
      {{ t('ziwei.reading.dynamic.natalPromptDesc') }}
      <button type="button" class="rpt-text-btn zw-inline-cta" @click="emit('jump-year', currentYear)">
        {{ t('ziwei.reading.dynamic.jumpCurrentYear', { year: currentYear }) }}
      </button>
    </p>

    <template v-else>
      <p v-if="layer === 'monthly'" class="rpt-src-note zw-month-note">
        {{ t('ziwei.reading.dynamic.monthlyHint') }}
      </p>

      <!-- 大限 / 流年细线双栏条（复用八字调候 .rpt-stat-row 规范） -->
      <div class="rpt-stat-row">
        <div v-if="radar.decadal_summary" class="rpt-stat">
          <span class="rpt-stat-l">
            {{
              t('ziwei.reading.dynamic.decadalLabel', {
                ganzhi: radar.decadal_summary.ganzhi,
                from: radar.decadal_summary.range?.[0] ?? '',
                to: radar.decadal_summary.range?.[1] ?? '',
              })
            }}
          </span>
          <strong>
            {{
              t('ziwei.reading.dynamic.decadalOverlay', {
                life: ziweiLabel(radar.decadal_summary.life_palace, 'palace', locale),
              })
            }}
          </strong>
          <div class="zw-mu-inline">
            <span v-for="m in radar.decadal_summary.mutagens" :key="m.mutagen" class="zw-mu-pair">
              <i :class="['mu', 'mu-' + m.mutagen]">{{ m.mutagen }}</i>{{ ziweiLabel(m.star, 'star', locale) }}
            </span>
          </div>
        </div>

        <div v-if="radar.yearly_summary" class="rpt-stat">
          <span class="rpt-stat-l">
            {{
              t('ziwei.reading.dynamic.yearlyLabel', {
                year: radar.yearly_summary.year,
                ganzhi: radar.yearly_summary.ganzhi,
              })
            }}
          </span>
          <strong>
            {{
              t('ziwei.reading.dynamic.yearlyOverlay', {
                life: ziweiLabel(radar.yearly_summary.life_palace, 'palace', locale),
              })
            }}
          </strong>
          <div class="zw-mu-inline">
            <span v-for="m in radar.yearly_summary.mutagens" :key="m.mutagen" class="zw-mu-pair">
              <i :class="['mu', 'mu-' + m.mutagen]">{{ m.mutagen }}</i>{{ ziweiLabel(m.star, 'star', locale) }}
            </span>
          </div>
        </div>
      </div>

      <!-- 引动宫位横排条（复用 .rpt-shen-line，无黑底胶囊与黄色大药丸） -->
      <div v-if="delta.activated_palaces.length" class="rpt-shen-line zw-pal-strip">
        <span class="zw-strip-label">{{ t('ziwei.reading.dynamic.activatedLabel') }}</span>
        <button
          v-for="pal in delta.activated_palaces"
          :key="pal"
          type="button"
          :class="['zw-pal-link', { 'is-repeated': repeatedSet.has(pal) }]"
          @click="emit('select-palace', pal)"
        >
          <span>{{ ziweiLabel(pal, 'palace', locale) }}</span>
          <sup v-if="repeatedSet.has(pal)" class="zw-rep-sup">{{ t('ziwei.reading.dynamic.repeatedTag') }}</sup>
        </button>
      </div>

      <!-- 流式岁运引动条目（复用八字岁运推演 .rpt-prose + .rpt-run-label） -->
      <div v-if="activations.length" class="zw-act-prose-list">
        <p v-for="act in visibleActivations" :key="act.activation_id" class="rpt-prose">
          <strong :class="['rpt-run-label', { 'is-yearly': act.period === 'yearly' }]">
            {{ t(`ziwei.reading.dynamic.layerTag.${act.period}`) }}
          </strong>
          <button
            v-if="act.target_palace"
            type="button"
            class="zw-act-clickable"
            @click="emit('select-palace', act.target_palace)"
          >
            {{ formatActivation(act) }}
          </button>
          <span v-else>{{ formatActivation(act) }}</span>
        </p>

        <button
          v-if="activations.length > 5"
          type="button"
          class="rpt-text-btn zw-more-link"
          @click="showAll = !showAll"
        >
          {{
            showAll
              ? t('ziwei.reading.dynamic.collapseActs')
              : t('ziwei.reading.dynamic.showAllActs', { count: activations.length - 5 })
          }}
        </button>
      </div>
      <p v-else class="rpt-prose zw-muted">{{ t('ziwei.reading.dynamic.noActivation') }}</p>

      <!-- 诚实边界一行浅灰附注 -->
      <p v-if="delta.change === 'insufficient_evidence'" class="rpt-src-note zw-boundary-note">
        {{ t('ziwei.reading.dynamic.boundaryText') }}
      </p>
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

const showAll = ref(false)

watch(() => [props.topic, props.radar?.yearly_summary?.year], () => {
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

// 按优先级排序：跨层重引 → 大限 → 流年（大限重于流年）
const activations = computed(() => {
  const raw = props.radar?.activation_set?.activations || []
  const rank = { cross_period: 0, decadal: 1, yearly: 2 }
  return [...raw].sort((a, b) => (rank[a.period] ?? 9) - (rank[b.period] ?? 9))
})

const visibleActivations = computed(() => (
  showAll.value ? activations.value : activations.value.slice(0, 5)
))

function formatActivation(act) {
  const target = ziweiLabel(act.target_palace, 'palace', locale.value)
  const focus = ziweiLabel(act.focus_palace, 'palace', locale.value)
  if (act.relation === 'repeated_focus') {
    return t('ziwei.reading.dynamic.actText.repeatedFocus', { target })
  }
  if (act.relation === 'mutagen_hits') {
    return t('ziwei.reading.dynamic.actText.mutagenHit', {
      mutagen: ziweiLabel(act.mutagen, 'mutagen', locale.value),
      target,
      star: ziweiLabel(act.star, 'star', locale.value),
    })
  }
  if (act.role_kind === 'period_topic_palace') {
    return t('ziwei.reading.dynamic.actText.topicOverlay', {
      role: ziweiLabel(act.period_role, 'palace', locale.value),
      target,
    })
  }
  return t('ziwei.reading.dynamic.actText.lifeOverlay', {
    target,
    focus,
    relation: t(`ziwei.reading.dynamic.relationLabel.${act.relation}`),
  })
}
</script>

<style scoped>
.zw-dyn-editorial {
  font-family: var(--font-serif);
}
.zw-inline-cta {
  margin-left: 8px;
  font-size: 13.5px;
  font-weight: 600;
  border-bottom: 1px solid var(--gold-border);
}
.zw-month-note {
  margin: 0 0 8px;
}
.zw-mu-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-muted);
}
.zw-mu-pair {
  display: inline-flex;
  align-items: center;
  gap: 3px;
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

.zw-pal-strip {
  margin-top: 0;
  border-top: 0;
  padding-top: 2px;
}
.zw-strip-label {
  font-size: 11px;
  color: var(--ink-dim);
}
.zw-pal-link {
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  font-size: 13.5px;
  color: var(--ink);
  cursor: pointer;
  transition: color 0.15s;
}
.zw-pal-link:hover {
  color: var(--gold);
}
.zw-pal-link.is-repeated {
  color: var(--gold);
  font-weight: 700;
}
.zw-rep-sup {
  font-size: 10px;
  margin-left: 2px;
  color: var(--gold);
  font-weight: 600;
}
.zw-act-prose-list {
  margin-top: 4px;
}
.rpt-run-label.is-yearly {
  color: var(--ink-muted);
}
.zw-act-clickable {
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.zw-act-clickable:hover {
  color: var(--gold);
}
.zw-more-link {
  margin-top: 4px;
  font-size: 12.5px;
}
.zw-muted {
  color: var(--ink-muted);
}
.zw-boundary-note {
  margin-top: 12px;
}
</style>
