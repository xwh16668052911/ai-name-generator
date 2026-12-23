/**
 * NameGenerator · 本地灵感算法核心（无任何依赖，浏览器 / Node 均可运行）
 *
 * 思路：从字库中按性别、字数组合出候选名字，再从 4 个维度打分（满分 100，展示封顶 99）：
 *   音韵 35 分：声调起伏（避免连续同调、连续三声）、避免声母/韵母重复（双声叠韵）
 *   寓意 30 分：与用户选择的期望寓意关键词匹配度
 *   风格 20 分：与用户选择的风格标签匹配度
 *   性别 15 分：与男孩/女孩倾向的契合度（中性字按 70% 计）
 */
(function (root, factory) {
  'use strict';
  var api = factory(root.NAME_DATA);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.NameGenerator = api;
})(typeof window !== 'undefined' ? window : globalThis, function (DATA) {
  'use strict';

  var TONE_MARKS = {
    'ā': 1, 'á': 2, 'ǎ': 3, 'à': 4,
    'ē': 1, 'é': 2, 'ě': 3, 'è': 4,
    'ī': 1, 'í': 2, 'ǐ': 3, 'ì': 4,
    'ō': 1, 'ó': 2, 'ǒ': 3, 'ò': 4,
    'ū': 1, 'ú': 2, 'ǔ': 3, 'ù': 4,
    'ǖ': 1, 'ǘ': 2, 'ǚ': 3, 'ǜ': 4
  };

  var BLESSINGS = {
    '智慧才华': '聪慧明理，才思敏捷',
    '健康平安': '平安顺遂，喜乐安康',
    '品德善良': '心地纯善，温润如玉',
    '勇敢坚毅': '坚韧不拔，勇毅前行',
    '文雅气质': '腹有诗书，气质自华',
    '阳光快乐': '向阳而生，常怀喜乐',
    '志存高远': '志存高远，鹏程万里',
    '前程兴旺': '前程似锦，未来可期',
    '温婉优雅': '温婉娴静，优雅从容'
  };
  var DEFAULT_BLESSING = '一生顺遂，自在从容';

  /* ---------------- 拼音工具 ---------------- */

  function stripTone(py) {
    return String(py || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function toneOf(py) {
    py = String(py || '');
    for (var i = 0; i < py.length; i++) {
      if (TONE_MARKS[py[i]]) return TONE_MARKS[py[i]];
    }
    return 0;
  }

  function initialOf(syl) {
    var m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])/.exec(syl);
    return m ? m[1] : '';
  }

  function capFirst(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  /* ---------------- 字库预处理 ---------------- */

  var CHARS = ((DATA && DATA.chars) || []).map(function (raw) {
    var syl = stripTone(raw.p);
    var ini = initialOf(syl);
    return {
      c: raw.c, p: raw.p, syl: syl, t: toneOf(raw.p),
      ini: ini, fin: syl.slice(ini.length),
      g: raw.g, s: raw.s || [], m: raw.m, k: raw.k || []
    };
  });

  var SINGLE_SURNAMES = (DATA && DATA.surnames) || {};
  var COMPOUND_SURNAMES = (DATA && DATA.compounds) || {};

  /**
   * 解析姓氏：返回 { raw, py, t, ini, fin, syl }
   * 未收录的姓氏 py 为 null，不影响起名，只是不参与姓氏声调搭配评分。
   */
  function parseSurname(input) {
    var raw = String(input == null ? '' : input).trim().replace(/\s+/g, '');
    if (!raw) return null;
    var len = Array.from(raw).length;
    var py = null;
    if (len >= 2 && COMPOUND_SURNAMES[raw]) py = COMPOUND_SURNAMES[raw];
    else if (len === 1 && SINGLE_SURNAMES[raw]) py = SINGLE_SURNAMES[raw];

    var info = { raw: raw, py: py, t: 0, ini: '', fin: '', syl: '' };
    if (py) {
      var parts = py.split(/\s+/);
      var last = parts[parts.length - 1];
      info.t = toneOf(last);
      info.syl = stripTone(last);
      info.ini = initialOf(info.syl);
      info.fin = info.syl.slice(info.ini.length);
    }
    return info;
  }

  /* ---------------- 评分 ---------------- */

  function evalCombo(chars, opts) {
    var penalty = 0;
    var tones = [], inis = [], fins = [];

    var surname = opts.surnameInfo || opts.surname;
    if (surname && surname.t) {
      tones.push(surname.t);
      inis.push(surname.ini);
      fins.push(surname.fin);
    }
    for (var i = 0; i < chars.length; i++) {
      tones.push(chars[i].t);
      inis.push(chars[i].ini);
      fins.push(chars[i].fin);
    }

    for (var j = 1; j < tones.length; j++) {
      var sameTone = tones[j] === tones[j - 1];
      if (sameTone) penalty += 10;
      if (sameTone && tones[j] === 3) penalty += 4; // 连续三声，读起来拗口
      if (inis[j] && inis[j] === inis[j - 1]) penalty += 4; // 双声
      if (fins[j] && fins[j] === fins[j - 1]) penalty += 4; // 叠韵
    }
    var toneScore = Math.max(0, 35 - penalty);

    // 寓意匹配 30 分
    var wishes = opts.wishes || [];
    var wishScore;
    if (!wishes.length) {
      wishScore = 30;
    } else {
      var hitWishes = 0;
      wishes.forEach(function (w) {
        if (chars.some(function (c) { return c.k.indexOf(w) !== -1; })) hitWishes++;
      });
      var hitChars = 0;
      chars.forEach(function (c) {
        if (c.k.some(function (k) { return wishes.indexOf(k) !== -1; })) hitChars++;
      });
      wishScore = 30 * (0.6 * hitWishes / wishes.length + 0.4 * hitChars / chars.length);
    }

    // 风格匹配 20 分
    var styles = opts.styles || [];
    var styleScore;
    if (!styles.length) {
      styleScore = 20;
    } else {
      var styleSum = 0;
      chars.forEach(function (c) {
        var hit = 0;
        styles.forEach(function (st) { if (c.s.indexOf(st) !== -1) hit++; });
        styleSum += hit / styles.length;
      });
      styleScore = 20 * styleSum / chars.length;
    }

    // 性别契合度 15 分
    var genderScore;
    if (!opts.gender || opts.gender === 'any') {
      genderScore = 15;
    } else {
      var gSum = 0;
      chars.forEach(function (c) { gSum += c.g === opts.gender ? 1 : 0.7; });
      genderScore = 15 * gSum / chars.length;
    }

    return Math.max(0, Math.min(99, Math.round(toneScore + wishScore + styleScore + genderScore)));
  }

  /* ---------------- 文案生成 ---------------- */

  function shortGloss(meaning) {
    var parts = String(meaning || '').split('，');
    return parts[parts.length - 1].replace(/^喻/, '');
  }

  function buildBlessing(wishes) {
    var picked = (wishes || []).slice(0, 2)
      .map(function (w) { return BLESSINGS[w]; })
      .filter(Boolean);
    if (!picked.length) return '愿TA' + DEFAULT_BLESSING;
    return '愿TA' + picked.join('；');
  }

  function buildMeaning(chars, wishes, name) {
    var gloss = chars.map(function (c) { return shortGloss(c.m); });
    var blessing = buildBlessing(wishes);
    var seed = 0;
    for (var i = 0; i < name.length; i++) seed += name.charCodeAt(i);
    var tpl = seed % 3;

    if (chars.length === 1) {
      var single = [
        '“' + name + '”寓意' + gloss[0] + '。' + blessing + '。',
        '取“' + chars[0].c + '”之' + gloss[0] + '，' + blessing + '。',
        '一字一意，皆是期许：“' + chars[0].c + '”为' + gloss[0] + '。' + blessing + '。'
      ];
      return single[tpl];
    }
    if (tpl === 0) {
      return '“' + name + '”寓意' + gloss[0] + '、' + gloss[1] + '。' + blessing + '。';
    }
    if (tpl === 1) {
      return '取“' + chars[0].c + '”之' + gloss[0] + '、“' + chars[1].c + '”之' + gloss[1] + '，' + blessing + '。';
    }
    return '“' + chars[0].c + '”为' + gloss[0] + '，“' + chars[1].c + '”为' + gloss[1] + '，一字一意皆是期许。' + blessing + '。';
  }

  function buildPinyin(surname, chars) {
    var given = chars.map(function (c, i) { return i === 0 ? capFirst(c.p) : c.p; }).join('');
    if (surname && surname.py) {
      return capFirst(surname.py.replace(/\s+/g, '')) + ' ' + given;
    }
    return given;
  }

  /* ---------------- 生成 ---------------- */

  function buildResult(chars, score, opts) {
    var surname = opts.surnameInfo;
    var given = chars.map(function (c) { return c.c; }).join('');
    var name = surname.raw + given;

    var matchedStyles = (opts.styles || []).filter(function (st) {
      return chars.some(function (c) { return c.s.indexOf(st) !== -1; });
    });
    var tags = matchedStyles.slice(0, 3);
    if (!tags.length) {
      tags = [];
      chars.forEach(function (c) {
        c.s.forEach(function (st) {
          if (tags.indexOf(st) === -1 && tags.length < 2) tags.push(st);
        });
      });
    }

    return {
      name: name,
      pinyin: buildPinyin(surname, chars),
      chars: chars.map(function (c) { return { c: c.c, m: c.m }; }),
      meaning: buildMeaning(chars, opts.wishes || [], name),
      source: '',
      score: score,
      tags: tags,
      engine: 'local'
    };
  }

  /**
   * 本地生成名字
   * @param {Object} opts { surnameInfo, gender: 'm'|'f'|'any', length: 1|2, styles: [], wishes: [] }
   * @param {number} count 生成数量
   * @param {Set|string[]} exclude 上一批已展示的名字，用于「换一批」去重
   */
  function generate(opts, count, exclude) {
    count = Math.max(1, Math.min(12, count || 6));
    var surnameInfo = opts.surnameInfo;
    if (!surnameInfo || !surnameInfo.raw) return [];

    var gender = opts.gender || 'any';
    var pool = CHARS.filter(function (c) {
      return gender === 'any' ? true : (c.g === gender || c.g === 'n');
    });
    var length = opts.length === 1 ? 1 : 2;

    var list = [];
    if (length === 1) {
      pool.forEach(function (c) {
        list.push({ chars: [c], score: evalCombo([c], opts) });
      });
    } else {
      for (var i = 0; i < pool.length; i++) {
        for (var j = 0; j < pool.length; j++) {
          if (i === j) continue;
          var a = pool[i], b = pool[j];
          if (a.syl === b.syl) continue; // 同音字组合（如 泽/择）读起来含混，直接跳过
          list.push({ chars: [a, b], score: evalCombo([a, b], opts) });
        }
      }
    }
    list.sort(function (x, y) { return y.score - x.score; });

    var excludeSet = exclude instanceof Set ? exclude : new Set(exclude || []);
    function fullName(item) {
      return surnameInfo.raw + item.chars.map(function (c) { return c.c; }).join('');
    }
    var fresh = list.filter(function (it) { return !excludeSet.has(fullName(it)); });
    var source = fresh.length >= count ? fresh : list;

    // 按分数加权随机抽样：分数越高权重越大，同分/近分之间随机，既保证质量又让每批结果不同
    var topScore = source.length ? source[0].score : 0;
    var topN = Math.min(source.length, Math.max(count * 10, 60));
    var top = source.slice(0, topN).map(function (it) {
      return { it: it, weight: Math.pow(2, (it.score - topScore) / 2.5) };
    });

    var picked = [];
    var firstCount = {};
    while (picked.length < count && top.length) {
      var avail = top.filter(function (w) {
        return picked.indexOf(w.it) === -1 && (firstCount[w.it.chars[0].c] || 0) < 2; // 同一批里首字最多出现两次
      });
      if (!avail.length) break;
      var total = 0;
      avail.forEach(function (w) { total += w.weight; });
      var roll = Math.random() * total;
      var chosen = avail[avail.length - 1];
      for (var a = 0; a < avail.length; a++) {
        roll -= avail[a].weight;
        if (roll <= 0) { chosen = avail[a]; break; }
      }
      picked.push(chosen.it);
      var key = chosen.it.chars[0].c;
      firstCount[key] = (firstCount[key] || 0) + 1;
    }
    if (picked.length < count) {
      top.forEach(function (w) {
        if (picked.length < count && picked.indexOf(w.it) === -1) picked.push(w.it);
      });
    }

    picked.sort(function (x, y) { return y.score - x.score; });
    return picked.map(function (it) { return buildResult(it.chars, it.score, opts); });
  }

  return {
    CHARS: CHARS,
    parseSurname: parseSurname,
    generate: generate,
    buildPinyin: buildPinyin,
    toneOf: toneOf,
    stripTone: stripTone
  };
});