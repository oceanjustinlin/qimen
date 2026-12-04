# 紫微解读待办

## 等待原书页面（用户提供）

- [ ] 核对《命理天机》第三章总论中的两处口径差异后，再决定是否升级 `knowledge/ziwei/ontology/stars.yaml` 及 `sanfang_aggregate`、`jia_palace`、`brightness_state`：
  - 亮度等级：《命理天机》采用 5 级（庙/旺/得地/平/陷），而 `iztro` 输出 7 级（庙/旺/得/利/平/不/陷），需确认 5 级与 7 级的映射口径。
  - 六煞星 OCR 误差：`03_第三章_星曜总论与庙旺表.md` 中“六煞星”两处把“陀罗”误识别为重复的“火星”，需对照原书确认。
- [ ] 完成 M2 剩余下半批（天府至破军 8 星 × 6 核心宫 = 48 条）及第五章「推断步骤和分类规则集锦」（p416 起）。
  - [x] M2 引擎底座（自动加载 `interpretations/star-in-palace/*.yaml`、宫星条件门禁、L4 `star_in_palace > star` 覆写与 `demoted_by` 追溯、`facets[]` 细分合成）已落地。
  - [x] M2 上半批（紫微、天机、太阳、武曲、天同、廉贞 6 星 × 命/官禄/财帛/夫妻/迁移/福德 6 宫 = 36 条已审核命题 + 36 条短摘录）已入库并更新回归基线。
- [x] 《飞星紫微斗数》第六卷 p249–270 已逐页原图校订入库（`knowledge/ziwei/sources/feixing-ziwei/`，新增 36 条摘录）：四化庙照、宫位五行受制得地、看命总论、大限重于流年、富贵贫贱杂局、星曜吉凶分组、博士十二神、诸星格局条件。
  - [x] 四化庙照修正项（M3 保守口径，8 条可执行修正项）已落地 `knowledge/ziwei/interpretations/transformations/core-mutagens.yaml`（配合纯事实特征 `palace_branch`）。
  - [x] L2 古籍格局识别层（28 条，标 `classical-reference`）已落地 `knowledge/ziwei/rules/pattern/classical-patterns.yaml` 与 `lib/ziweiPatternEvaluator.cjs`。
  - [ ] 待补齐上述口径确认后再推进：`sanfang_aggregate` 星曜分组、`jia_palace` 夹格清单与 `brightness_state` 亮度顺序维持 `pending_source`（p259 星曜分组把武曲、破军列入凶曜组，需与《命理天机》交叉核对）。

## 需要确认的设计决策

- [x] 维度改为跨体系共享（设计文档 §6.2、§18）。
- [x] 审核 18 条草稿维度标注（14 条主星 → 主体状态；化禄、化权、化科 → 助力；化忌 → 制约），已升为 `reviewed` 并接入 L4 主题合成（`lib/ziweiStaticAssessment.cjs`）。
- [x] Stage 8–9 动态激活与状态差分首期实现（`lib/ziweiDynamicAssessment.cjs`）：只识别 PRD 许可的 6 类连接，无已审核动态命题时严格返回 `insufficient_evidence`；后续等原书到位后再评估是否扩展连接口径（单侧邻宫、跨层禄忌交叠、大限作用点重复等）。
- [ ] 确认 `lib/divinationDimensions.js` 中各子类的内容维度清单。
- [ ] 是否在共享主题树中新增「自我画像 / 性格」类别：紫微、八字的整体报告目前没有对应节点（category 为 null）。新增会改变问事路由的分类 prompt，需要单独评估。

参见 [`ziwei-interpretation-model-design.md`](./ziwei-interpretation-model-design.md) §11、§14、§16、§19。
