/**
 * AI 起名接口（Vercel Serverless Function · Node.js ESM）
 *
 * GET  /api/name  → 检查 AI 是否已配置：{ ready, model }
 * POST /api/name  → 调用兼容 OpenAI Chat Completions 协议的大模型生成名字
 *   Body: { surname, gender: 'm'|'f'|'any', length: 1|2, styles: [], wishes: [], count }
 *
 * 需要配置的环境变量：
 *   AI_API_KEY   必填，大模型 API Key
 *   AI_BASE_URL  可选，默认 https://api.deepseek.com/v1
 *   AI_MODEL     可选，默认 deepseek-chat
 */

const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';
const DEFAULT_MODEL = 'deepseek-chat';
const MAX_COUNT = 8;

const ALLOWED_STYLES = ['古风', '文雅', '大气', '阳光', '简约', '独特'];
const ALLOWED_WISHES = ['智慧才华', '健康平安', '品德善良', '勇敢坚毅', '文雅气质', '阳光快乐', '志存高远', '前程兴旺', '温婉优雅'];

const SYSTEM_PROMPT = `你是一位精通汉语语言学、古典文学与传统起名文化的中文起名顾问。请依据用户给出的姓氏、性别倾向、名字字数、风格偏好与期望寓意，创作寓意美好、读音顺畅、字形美观的中文名字。

请严格遵守以下要求：
1. 名字 = 姓氏 + 名，名的字数必须严格等于用户要求的字数。
2. 避免生僻难认字、多音字、不雅谐音（包括网络用语与方言谐音）以及拗口组合；声调要有起伏，读起来朗朗上口。
3. 每个字给出简洁准确的字典义；整体寓意自然真诚，不堆砌辞藻；不要编造不存在的古诗出处，确无出处时 source 填空字符串。
4. 给出的名字互不相同，风格贴合用户偏好。
5. 只输出一个合法的 JSON 对象，不要输出 Markdown 代码块、解释或任何其他文字。

输出 JSON 结构：
{
  "names": [
    {
      "name": "完整姓名，如 李泽宇",
      "pinyin": "带声调的拼音，如 Lǐ Zéyǔ",
      "chars": [ { "char": "泽", "meaning": "恩泽、润泽，喻恩惠深厚" } ],
      "meaning": "整体寓意与祝愿，30～60 字",
      "source": "典故或出处，没有则填空字符串",
      "score": 95,
      "tags": ["文雅", "大气"]
    }
  ]
}
要求：score 为 85～99 的整数；chars 的数量必须等于名字字数；tags 选 2～3 个风格词。`;

/* ---------------- 参数清洗 ---------------- */

function sanitizeText(value, maxLen) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

function pickAllowed(list, allowed) {
  if (!Array.isArray(list)) return [];
  const picked = [];
  list.forEach((item) => {
    if (typeof item === 'string' && allowed.includes(item) && !picked.includes(item)) picked.push(item);
  });
  return picked;
}

/* ---------------- 解析与规整模型输出 ---------------- */

function parseJsonLoose(text) {
  const raw = String(text || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(raw);
  } catch (e) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(raw.slice(start, end + 1));
    } catch (e2) {
      return null;
    }
  }
}

function normalizeName(item) {
  if (!item || typeof item !== 'object') return null;
  const name = sanitizeText(item.name, 8);
  if (!name) return null;

  const chars = (Array.isArray(item.chars) ? item.chars : [])
    .map((x) => ({
      char: sanitizeText(x && (x.char != null ? x.char : x.c), 2),
      meaning: sanitizeText(x && (x.meaning != null ? x.meaning : x.m), 60),
    }))
    .filter((x) => x.char);

  const rawScore = Math.round(Number(item.score));
  return {
    name,
    pinyin: sanitizeText(item.pinyin, 40),
    chars,
    meaning: sanitizeText(item.meaning, 160),
    source: sanitizeText(item.source, 120),
    score: Number.isFinite(rawScore) ? Math.max(60, Math.min(99, rawScore)) : 92,
    tags: Array.isArray(item.tags)
      ? item.tags.map((t) => sanitizeText(t, 12)).filter(Boolean).slice(0, 4)
      : [],
  };
}

/* ---------------- 入口 ---------------- */

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      ready: Boolean(process.env.AI_API_KEY),
      model: process.env.AI_MODEL || DEFAULT_MODEL,
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI 服务尚未配置',
      hint: '请在 Vercel 项目 Settings → Environment Variables 中添加 AI_API_KEY（可选 AI_BASE_URL、AI_MODEL），保存后重新部署。',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  if (!body || typeof body !== 'object') body = {};

  const surname = sanitizeText(body.surname, 4).replace(/\s+/g, '');
  if (!surname) return res.status(400).json({ error: '请提供姓氏' });

  const gender = ['m', 'f', 'any'].includes(body.gender) ? body.gender : 'any';
  const length = Number(body.length) === 1 ? 1 : 2;
  const styles = pickAllowed(body.styles, ALLOWED_STYLES);
  const wishes = pickAllowed(body.wishes, ALLOWED_WISHES);
  const count = Math.max(1, Math.min(MAX_COUNT, Math.round(Number(body.count)) || 6));

  const genderText = { m: '男孩', f: '女孩', any: '不限' }[gender];
  const userPrompt = [
    `姓氏：${surname}`,
    `性别倾向：${genderText}`,
    `名字字数：${length === 1 ? '单字名（姓氏 + 1 个字）' : '双字名（姓氏 + 2 个字）'}`,
    `风格偏好：${styles.length ? styles.join('、') : '无特别偏好，请均衡搭配'}`,
    `期望寓意：${wishes.length ? wishes.join('、') : '无特别要求，寓意积极美好即可'}`,
    `生成数量：${count} 个`,
    '',
    '请只输出 JSON。',
  ].join('\n');

  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = process.env.AI_MODEL || DEFAULT_MODEL;

  let upstream;
  try {
    upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.9,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    console.error('[api/name] fetch failed:', err && err.message);
    return res.status(isTimeout ? 504 : 502).json({
      error: isTimeout ? 'AI 服务响应超时，请稍后重试' : '无法连接 AI 服务，请检查网络或 AI_BASE_URL 配置',
    });
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    console.error('[api/name] upstream error', upstream.status, detail.slice(0, 300));
    let hint = '';
    if (upstream.status === 401 || upstream.status === 403) hint = '（API Key 无效或无权限）';
    else if (upstream.status === 429) hint = '（请求过于频繁或额度不足）';
    return res.status(502).json({ error: `AI 服务返回错误 ${upstream.status}${hint}，请稍后重试` });
  }

  const data = await upstream.json().catch(() => null);
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!content) {
    console.error('[api/name] empty content');
    return res.status(502).json({ error: 'AI 返回内容为空，请重试' });
  }

  const parsed = parseJsonLoose(content);
  if (!parsed || !Array.isArray(parsed.names)) {
    console.error('[api/name] unparsable content', String(content).slice(0, 300));
    return res.status(502).json({ error: 'AI 返回格式异常，请重试' });
  }

  const names = parsed.names.map(normalizeName).filter(Boolean).slice(0, count);
  if (!names.length) return res.status(502).json({ error: 'AI 没有返回可用的名字，请稍后重试' });

  return res.status(200).json({ names, engine: 'ai', model });
}