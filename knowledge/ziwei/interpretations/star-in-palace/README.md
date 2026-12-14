# M2：星入具体宫位（`star-in-palace`）知识入库规范

> 对应设计文档：[`docs/ziwei-interpretation-model-design.md`](../../../docs/ziwei-interpretation-model-design.md) §6、§8、§11、§14
> 自动加载：`scripts/ziwei_report_evidence.cjs` 会按文件名顺序自动加载本目录下所有 `*.yaml` / `*.yml` 文件。

## 1. 十二宫星入宫文件（已全部完成：12 宫 × 14 主星 = 168/168 条，均装配 M3 可执行修正项）

| 文件 | 宫位 | 数量 | 主要挂靠主题 (`topics`) | 点亮的共享维度 / 槽位 |
| --- | --- | --- | --- | --- |
| `guanlu.yaml` | 官禄宫 | 14 | `career` | `career_direction.work_style`、`role_fit`、`career_stability`、`industry_fit.industry_affinity`、`entrepreneurship_vs_job.autonomy_fit`、`risk_appetite` |
| `caibo.yaml` | 财帛宫 | 14 | `wealth` | `general_wealth.income_mode`、`retention`、`wealth_capacity.wealth_capacity`、`retention`、`income_model.income_mode` |
| `fuqi.yaml` | 夫妻宫 | 14 | `relationship` | `marriage_pattern.interaction_style`、`relationship_stability`、`expectation_gap`、`partner_profile.partner_traits` |
| `ming.yaml` | 命宫 | 14 | `overall`（及跨主题主干） | `subject_state` 槽位 |
| `qianyi.yaml` | 迁移宫 | 14 | `overall`、`career`、`travel` | `environment` 槽位 |
| `fude.yaml` | 福德宫 | 14 | `overall`、`wealth`、`relationship` | `subject_state` / `constraint` 槽位 |
| `tianzhai.yaml` | 田宅宫 | 14 | `wealth`、`family` | `wealth_capacity.retention`、`environment`（已汇入 `wealth` 报告） |
| `zinv.yaml` | 子女宫 | 14 | `relationship`、`family` | `interaction` / `constraint`（已汇入 `relationship` 报告） |
| `xiongdi.yaml` | 兄弟宫 | 14 | `family` | `interaction`（现代同侪/手足协作） |
| `jie.yaml` | 疾厄宫 | 14 | `health` | `subject_state`（严格非医疗日常保养与减压提醒） |
| `jiaoyou.yaml` | 交友宫 | 14 | `career` | `environment` / `constraint`（团队下属与合作风控） |
| `fumu.yaml` | 父母宫 | 14 | `family`、`learning` | `environment` / `constraint`（长辈、师长与上司互动） |

> 全部 **14 颗主星 × 12 宫 = 168 条** 星入宫命题已入库，均装配可执行 M3 修正项（庙旺/落陷、三方吉煞、重点宫位及天相夹宫），并通过 `scripts/ziwei_interpretations.test.cjs` 完整矩阵与安全门禁校验。

## 2. 强制门禁（加载器自动校验）

1. **宫位与星曜强约束**：`subject` 必须同时声明 `palace` 和 `stars`，且 `conditions` 中每颗主体星都必须有对应的 `{ "feature": "palace_has_star", "palace": "<宫位>", "star": "<星>" }` 谓词。
2. **来源视觉复核门禁**：只有 `status: "reviewed"` 且 `evidence[]` 全部在 `sources/*/excerpts.jsonl` 中完成 `ocr_status: "visually_verified"` 的命题才进入线上报告；`draft_ocr` / `extracted` 状态文件可提前入库作草稿，运行时自动被门禁过滤。
3. **非确定性与安全短语**：`language_policy.deterministic` 必须为 `false`，且 `claim.tendency` 不得命中 `policies/safety.yaml` 禁止词或性别刻板/宿命/寿夭断语。
4. **L4 泛化降级**：同一槽位或细分维度同时命中 `star_in_palace` 与泛化单星命题（`major-stars.yaml`）时，`star_in_palace` 自动成为 `dominant`，同星泛化命题保留在 `supporting` 中并标注 `demoted_by`。

## 3. 命题模板（`ziwei-interpretations/v2`）

```json
{
  "schema_version": "ziwei-interpretations/v2",
  "propositions": [
    {
      "id": "interp.star-in-palace.tianji.guanlu.v1",
      "title": "天机入官禄宫的策划与应变倾向",
      "school": "sanhe-core",
      "scope": "natal",
      "status": "reviewed",
      "topics": ["career"],
      "subject": { "palace": "官禄宫", "stars": ["天机"] },
      "conditions": {
        "all": [{ "feature": "palace_has_star", "palace": "官禄宫", "star": "天机" }]
      },
      "claim": {
        "tendency": "工作中更倾向以策划、分析、方案优化和多线应变见长，适合需要持续学习与调整的岗位；岗位变动频率通常相对偏高。",
        "strength": "medium"
      },
      "modifier_notes": {
        "strengthen": ["庙旺或会昌曲、辅弼、化科时，专业策划与稳定输出更明显"],
        "weaken": ["煞忌集中时，容易因思路反复或频繁变动增加切换成本"]
      },
      "modifiers": [],
      "facet_annotations": [
        {
          "slot": "subject_state",
          "category": "career_business",
          "subcategory": "career_direction",
          "facet": "work_style",
          "polarity": "neutral",
          "review_status": "reviewed"
        }
      ],
      "language_policy": {
        "deterministic": false,
        "forbidden_phrases": ["必然转行", "注定漂泊"]
      },
      "evidence": ["source.mingli-tianji.p82.tianji-guanlu"],
      "confidence": "medium",
      "risk": "low"
    }
  ]
}
```

## 4. 待补《命理天机》第三章页码参考（基于已入库 `page-map.jsonl`）

| 主星 | 星情总论起始印刷页（PDF 页） | 十二宫分论大致印刷页区间 |
| --- | --- | --- |
| 紫微 | p51（PDF 64） | p52–72 |
| 天机 | p73（PDF 86） | p74–91 |
| 太阳 | p92（PDF 105） | p93–110 |
| 武曲 | p111（PDF 124） | p112–128 |
| 天同 | p129（PDF 142） | p130–142 |
| 廉贞 | p143（PDF 156） | p144–161 |
| 天府 | p162（PDF 175） | p163–174 |
| 太阴 | p175（PDF 188） | p176–191 |
| 贪狼 | p192（PDF 205） | p193–209 |
| 巨门 | p210（PDF 223） | p211–226 |
| 天相 | p227（PDF 240） | p228–240 |
| 天梁 | p241（PDF 254） | p242–256 |
| 七杀 | p257（PDF 270） | p258–272 |
| 破军 | p273（PDF 286） | p274 起 |
