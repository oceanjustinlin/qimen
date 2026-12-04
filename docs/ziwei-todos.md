# 紫微解读待办

## 等待原书页面（用户提供）

- [x] **解冻 `stars.yaml` 本体与 3 类 L1 特征方法 + M3 深度修正项**：
  - [x] 依据《命理天机》第三章总论与辅煞分论入库 3 条本体方法摘录，核定 5 级 vs `iztro` 7 级保守映射（庙旺 `rank>=6`、落陷 `rank<=1`）、校回 OCR 笔误「陀罗」并对齐「地空=天空」。
  - [x] `knowledge/ziwei/ontology/stars.yaml` 与 `brightness_state`、`sanfang_aggregate`、`jia_palace` 升为 `reviewed`；`lib/ziweiFeatureConditions.cjs` 扩展支持 `jia_palace` 按 `pair_id` / `group`（`auspicious` / `malefic`）匹配。
  - [x] 全部 168 条星入宫命题已装配可执行 M3 修正项（庙旺增强、落陷减弱、三方吉星/禄存增强、三方多煞减弱，及重点宫位与天相的邻宫吉/煞夹宫修正项），L4 强度推演实时响应盘面结构。
- [x] **M2 十二宫全量完成（14 主星 × 12 宫 = 168/168 条）**：
  - [x] 核心 6 宫（命、官禄、财帛、夫妻、迁移、福德 = 84 条）与扩展 6 宫（田宅、子女、兄弟、疾厄、交友、父母 = 84 条）全部入库，其中田宅宫已自动汇入 `wealth` 报告、子女宫已自动汇入 `relationship` 报告；疾厄宫严格按 `safety.yaml` 仅保留非医疗日常保养提醒。
  - [x] 全库已审核命题升级至 **191 条**（23 基础 + 168 星入宫）、短摘录 **194 条**、回归基线报告结论 **186 条**。
- [ ] 下一步扩展（`06`/`07`/`08` 章节已就位）：
  - 评估是否解冻 `flying_mutagen`、`empty_palace_borrow`、`mutagen_stack`（结合《命理天机》第三章十天干四化碰撞与第五章宫干四化规则）。
  - 评估新增 `family` / `health` / `learning` 报告模板（目前 `xiongdi`/`jie`/`jiaoyou`/`fumu` 命题已就位，待模板与共享维度树确认后即可一键点亮）及第五章专题规则（职业、合伙、择偶）。
- [x] 《飞星紫微斗数》第六卷 p249–270 已逐页原图校订入库（`knowledge/ziwei/sources/feixing-ziwei/`，新增 36 条摘录）：四化庙照、宫位五行受制得地、看命总论、大限重于流年、富贵贫贱杂局、星曜吉凶分组、博士十二神、诸星格局条件。
  - [x] 四化庙照修正项（M3 保守口径，8 条可执行修正项）已落地 `knowledge/ziwei/interpretations/transformations/core-mutagens.yaml`（配合纯事实特征 `palace_branch`）。
  - [x] L2 古籍格局识别层（28 条，标 `classical-reference`）已落地 `knowledge/ziwei/rules/pattern/classical-patterns.yaml` 与 `lib/ziweiPatternEvaluator.cjs`。

## 需要确认的设计决策

- [x] 维度改为跨体系共享（设计文档 §6.2、§18）。
- [x] 审核 18 条草稿维度标注（14 条主星 → 主体状态；化禄、化权、化科 → 助力；化忌 → 制约），已升为 `reviewed` 并接入 L4 主题合成（`lib/ziweiStaticAssessment.cjs`）。
- [x] Stage 8–9 动态激活与状态差分首期实现（`lib/ziweiDynamicAssessment.cjs`）：只识别 PRD 许可的 6 类连接，无已审核动态命题时严格返回 `insufficient_evidence`；后续等原书到位后再评估是否扩展连接口径（单侧邻宫、跨层禄忌交叠、大限作用点重复等）。
- [ ] 确认 `lib/divinationDimensions.js` 中各子类的内容维度清单。
- [ ] 是否在共享主题树中新增「自我画像 / 性格」类别：紫微、八字的整体报告目前没有对应节点（category 为 null）。新增会改变问事路由的分类 prompt，需要单独评估。

参见 [`ziwei-interpretation-model-design.md`](./ziwei-interpretation-model-design.md) §11、§14、§16、§19。
