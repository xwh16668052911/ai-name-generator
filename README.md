# AI 起名 · 赐子千金，不如赐子好名

输入姓氏与心中期许，一键生成**朗朗上口、寓意绵长**的中文名字。

- **零依赖纯静态前端**：双击 `index.html` 就能用，内置 128 个精选起名字的本地灵感算法，开箱即用
- **AI 创作模式**：部署到 Vercel 并配置一个 API Key，即可切换为大模型起名，附带字义、整体寓意与典故出处
- **完整交互**：男孩 / 女孩 / 不限、单字名 / 双字名、6 种风格、9 种期望寓意自由组合；支持「换一批」、收藏（localStorage）、一键复制
- **宣纸朱砂的国风界面**：响应式布局，手机打开也清爽好看

---

## 一、功能一览

| 功能 | 本地灵感（默认） | AI 创作（需配置 Key） |
| --- | --- | --- |
| 需要 API Key | 否 | 是（`AI_API_KEY`） |
| 名字来源 | 内置字库 + 评分算法 | 大模型（默认 DeepSeek，兼容任意 OpenAI 协议服务） |
| 字义 / 寓意 | 自动组合生成 | 模型逐字解读 + 整体寓意 + 可选出处 |
| 评分 | 四维评分（音韵 35 + 寓意 30 + 风格 20 + 性别 15，封顶 99） | 模型给出 85～99 的参考分 |
| 离线可用 | ✅ 支持（直接打开 HTML） | ❌ 需要网络与后端 |

其他：换一批自动避开已出现的名字；收藏保存在浏览器本地；结果卡片一键复制文案。

### 本地灵感算法怎么打分

从字库按性别倾向、字数组合出候选名字，再从 4 个维度打分（满分 100，展示时封顶 99）：

| 维度 | 分值 | 规则 |
| --- | --- | --- |
| 音韵 | 35 | 相邻字（含姓氏末字）声调完全相同 −10；连续两个三声再 −4；声母相同（双声）−4；韵母相同（叠韵）−4 |
| 寓意 | 30 | 与所选「期望寓意」标签的匹配程度（命中关键词数 60% + 命中字数 40%） |
| 风格 | 20 | 名字用字与所选「风格偏好」的匹配程度 |
| 性别 | 15 | 与男孩 / 女孩倾向的契合度，中性字按 70% 计；选「不限」直接满分 |

另外：双字名不会出现同音字组合（如「泽 / 择」）；同一批结果里首字最多出现两次；按分数加权随机抽样，所以每次「换一批」质量在线又各不相同。

---

## 二、目录结构

```
.
├── index.html            # 页面
├── styles.css            # 国风样式
├── app.js                # 前端交互：表单、结果渲染、收藏、复制、调用 /api/name
├── generator.js          # 本地灵感算法（拼音声调、评分、生成文案，无依赖）
├── data/
│   └── characters.js     # 字库（128 字）、常见单姓 / 复姓拼音、风格与寓意标签
├── api/
│   └── name.js           # Vercel Serverless Function → GET 查状态 / POST 调大模型起名
├── vercel.json           # Vercel 配置
├── package.json          # 脚本与元信息（无第三方依赖）
├── .env.example          # 环境变量示例
└── .gitignore
```

---

## 三、本地运行

### 方式 A：只看本地灵感（最简单）

直接双击打开 `index.html` 即可，无需安装任何东西。

> 本地打开时没有后端，AI 开关会提示「使用本地灵感」，其余功能（含收藏）全部正常。

### 方式 B：连同 AI 接口一起本地调试

需要 Node.js 18+ 与 Vercel CLI：

```bash
npm install -g vercel
vercel login

# 复制环境变量模板，填入你的 AI_API_KEY
cp .env.example .env.local      # Windows 可直接把 .env.example 复制为 .env.local

vercel dev                      # 默认 http://localhost:3000
```

访问 <http://localhost:3000>。此时页面顶部 AI 开关显示「已就绪 · deepseek-chat」，打开即进入 AI 创作模式。

---

## 四、部署到 Vercel（让 AI 模式生效）

### 方式一：网页导入（推荐）

1. 打开 <https://vercel.com/new>，导入本仓库 `ai-name-generator`
2. Framework Preset 选 **Other**，直接 Deploy
3. 进入项目 **Settings → Environment Variables**，添加：
   - `AI_API_KEY` = 你的大模型 Key（必填）
   - `AI_BASE_URL` = 接口地址（可选，默认 `https://api.deepseek.com/v1`）
   - `AI_MODEL` = 模型名（可选，默认 `deepseek-chat`）
4. 保存后 **Redeploy** 一次，访问正式域名即可看到 AI 开关「已就绪」

### 方式二：命令行

```bash
cd ai-name-generator
vercel
vercel --prod
# 再到 Vercel 控制台配置上面的环境变量并 Redeploy
```

> 不配 `AI_API_KEY` 也能正常部署：页面会自动降级为本地灵感模式，AI 开关保持禁用并提示原因。

---

## 五、AI 服务配置说明

后端按 **OpenAI Chat Completions 兼容协议** 调用 `POST {AI_BASE_URL}/chat/completions`，因此主流国内大模型都能直接接。常见配置参考（模型名与地址以各家官方文档为准）：

| 服务 | AI_BASE_URL | AI_MODEL 示例 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| 通义千问（DashScope 兼容模式） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| 月之暗面 Kimi | `https://api.moonshot.cn/v1` | `kimi-k2-turbo-preview` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |

**安全提醒**：Key 只配置在服务端环境变量里，前端永远拿不到；`.env*` 已加入 `.gitignore`，请勿把真实 Key 提交到仓库。

---

## 六、接口说明

### `GET /api/name`

检查服务端是否已配置 AI。

```json
{ "ready": true, "model": "deepseek-chat" }
```

### `POST /api/name`

请求体：

```json
{
  "surname": "李",
  "gender": "m",
  "length": 2,
  "styles": ["古风", "文雅"],
  "wishes": ["智慧才华", "志存高远"],
  "count": 6
}
```

- `gender`：`m` 男孩 / `f` 女孩 / `any` 不限
- `length`：`1` 单字名 / `2` 双字名
- `styles`：`古风`、`文雅`、`大气`、`阳光`、`简约`、`独特`
- `wishes`：`智慧才华`、`健康平安`、`品德善良`、`勇敢坚毅`、`文雅气质`、`阳光快乐`、`志存高远`、`前程兴旺`、`温婉优雅`
- `count`：1～8

响应：

```json
{
  "engine": "ai",
  "model": "deepseek-chat",
  "names": [
    {
      "name": "李泽宇",
      "pinyin": "Lǐ Zéyǔ",
      "chars": [{ "char": "泽", "meaning": "恩泽、润泽，喻恩惠深厚" }],
      "meaning": "“李泽宇”寓意恩惠深厚、气度宽广。愿TA聪慧明理，才思敏捷。",
      "source": "",
      "score": 95,
      "tags": ["文雅", "大气"]
    }
  ]
}
```

未配置 Key 返回 `503`；方法不支持返回 `405`；上游模型异常返回 `502` / `504`，前端会自动提示并回退到本地灵感结果。

---

## 七、常见问题

**1. 打开后 AI 开关是灰色的？**
本地直接双击打开、或部署后未配置 `AI_API_KEY` 都会如此，属于正常降级，本地灵感模式照常可用。配置环境变量后需 **Redeploy** 才会生效。

**2. AI 模式报「格式异常」「响应超时」？**
换一个更强的 `AI_MODEL`，或稍后重试；后端已对模型输出做了 JSON 容错解析，偶发失败会自动回退到本地结果。

**3. 想加自己的起名字？**
编辑 `data/characters.js` 的 `chars` 数组即可，字段说明见文件头部注释：`c` 字、`p` 带声调拼音、`g` 性别倾向、`s` 风格标签、`m` 字义意象、`k` 期望寓意标签。

**4. 姓的拼音没收录怎么办？**
常见单姓 175 个、复姓 37 个已内置；未收录的姓氏仍可正常起名，只是不参与姓氏声调搭配评分。可以在 `data/characters.js` 的 `surnames` / `compounds` 中自行补充。

**5. 收藏会同步吗？**
不会。收藏保存在当前浏览器的 `localStorage`（键名 `ai-name-generator:favs:v1`），清除浏览器数据会丢失。

---

## 八、免责声明

名字由本地算法或 AI 大模型生成，仅供起名参考，不含生辰八字排盘。实际取名请结合家族辈分、方言读音、字形书写等综合斟酌。