/* global NameGenerator, NAME_DATA */
(function () {
  'use strict';

  var NG = window.NameGenerator;
  var FAV_KEY = 'ai-name-generator:favs:v1';
  var BATCH_SIZE = 6;

  function $(sel, root) { return (root || document).querySelector(sel); }

  var els = {
    form: $('#nameForm'),
    surname: $('#surname'),
    surnameHint: $('#surnameHint'),
    genderGroup: $('#genderGroup'),
    lengthGroup: $('#lengthGroup'),
    styleChips: $('#styleChips'),
    wishChips: $('#wishChips'),
    aiToggle: $('#aiToggle'),
    aiStatus: $('#aiStatus'),
    submitBtn: $('#submitBtn'),
    formMsg: $('#formMsg'),
    resultsSection: $('#resultsSection'),
    resultsTitle: $('#resultsTitle'),
    resultsSub: $('#resultsSub'),
    refreshBtn: $('#refreshBtn'),
    cards: $('#cards'),
    favoritesSection: $('#favoritesSection'),
    favList: $('#favList'),
    clearFav: $('#clearFav'),
    toast: $('#toast')
  };

  var state = {
    gender: 'm',
    length: 2,
    styles: [],
    wishes: [],
    aiReady: false,
    aiModel: '',
    aiOn: false,
    loading: false,
    shown: new Set(),
    currentResults: [],
    favorites: loadFavorites()
  };

  /* ================= 收藏（localStorage） ================= */

  function loadFavorites() {
    try {
      var arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveFavorites() {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(state.favorites)); } catch (e) { /* 忽略隐私模式下的写入失败 */ }
  }

  function isFaved(name) {
    return state.favorites.some(function (f) { return f.name === name; });
  }

  /* ================= 通用小工具 ================= */

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var toastTimer = null;
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 2400);
  }

  function showFormMsg(msg) {
    els.formMsg.textContent = msg;
    els.formMsg.hidden = false;
  }

  function hideFormMsg() {
    els.formMsg.hidden = true;
    els.formMsg.textContent = '';
  }

  /* ================= 表单交互 ================= */

  function renderChips(container, items, key) {
    container.innerHTML = '';
    items.forEach(function (label) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        var arr = state[key];
        var i = arr.indexOf(label);
        var on;
        if (i === -1) { arr.push(label); on = true; } else { arr.splice(i, 1); on = false; }
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      container.appendChild(btn);
    });
  }

  function bindSegmented(container, key, parser) {
    var btns = Array.prototype.slice.call(container.querySelectorAll('.seg'));
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        btns.forEach(function (b) {
          b.classList.remove('active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-checked', 'true');
        state[key] = parser(btn.getAttribute('data-value'));
      });
    });
  }

  function setLoading(flag) {
    state.loading = flag;
    els.submitBtn.disabled = flag;
    els.refreshBtn.disabled = flag;
    els.submitBtn.innerHTML = flag
      ? '<span class="spinner" aria-hidden="true"></span>正在起名…'
      : '开始起名';
    els.refreshBtn.textContent = flag ? '生成中…' : '换一批';
  }

  /* ================= AI 接口 ================= */

  function setAIStatus(text, cls) {
    els.aiStatus.textContent = text;
    els.aiStatus.className = 'ai-status' + (cls ? ' ' + cls : '');
  }

  function disableAI(tip) {
    state.aiReady = false;
    state.aiOn = false;
    els.aiToggle.checked = false;
    els.aiToggle.disabled = true;
    var wrap = els.aiToggle.closest ? els.aiToggle.closest('.switch') : null;
    if (wrap) wrap.title = tip || '';
    els.aiStatus.textContent = '使用本地灵感';
    els.aiStatus.className = 'ai-status';
  }

  function detectAI() {
    if (location.protocol === 'file:') {
      disableAI('AI 创作模式需部署到 Vercel 并配置 AI_API_KEY；当前为本地直接打开，使用本地灵感算法。');
      return;
    }
    fetch('/api/name', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    }).then(function (data) {
      if (data && data.ready) {
        state.aiReady = true;
        state.aiModel = data.model || '';
        els.aiToggle.disabled = false;
        setAIStatus('已就绪' + (state.aiModel ? ' · ' + state.aiModel : ''), 'ready');
      } else {
        disableAI('服务端未配置 AI_API_KEY 环境变量，暂用本地灵感算法。');
      }
    }).catch(function () {
      disableAI('未检测到 AI 接口，当前使用本地灵感算法。');
    });
  }

  function callAI(opts, count) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 45000);
    var body = {
      surname: opts.surnameInfo.raw,
      gender: opts.gender,
      length: opts.length,
      styles: opts.styles,
      wishes: opts.wishes,
      count: count
    };
    return fetch('/api/name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || ('AI 服务返回错误（' + res.status + '）'));
        if (!data.names || !data.names.length) throw new Error('AI 没有返回可用的名字');
        return data.names.map(function (n) { return normalizeAIName(n, opts.surnameInfo.raw); });
      });
    }, function (err) {
      if (err && err.name === 'AbortError') throw new Error('AI 响应超时');
      throw new Error('无法连接 AI 服务');
    }).finally(function () { clearTimeout(timer); });
  }

  function normalizeAIName(n, surname) {
    var name = String(n.name || '').trim();
    if (name && name.indexOf(surname) !== 0) name = surname + name;
    var chars = (n.chars || []).map(function (x) {
      return { c: String(x.char || x.c || ''), m: String(x.meaning || x.m || '') };
    }).filter(function (x) { return x.c; });
    return {
      name: name,
      pinyin: String(n.pinyin || ''),
      chars: chars,
      meaning: String(n.meaning || ''),
      source: String(n.source || ''),
      score: Math.max(60, Math.min(99, Math.round(Number(n.score) || 92))),
      tags: Array.isArray(n.tags) ? n.tags.slice(0, 4).map(String) : [],
      engine: 'ai'
    };
  }

  /* ================= 起名主流程 ================= */

  function localBatch(opts) {
    var names = NG.generate(opts, BATCH_SIZE, state.shown);
    if (!names.length) {
      state.shown = new Set();
      names = NG.generate(opts, BATCH_SIZE, state.shown);
    }
    return { names: names, engine: 'local' };
  }

  function handleGenerate(isRefresh) {
    if (state.loading) return;
    var raw = els.surname.value.trim();
    if (!/^[\u4e00-\u9fa5]{1,2}$/.test(raw)) {
      showFormMsg('请输入 1–2 个汉字的姓氏，例如：李、王、欧阳');
      els.surname.focus();
      return;
    }
    hideFormMsg();

    var opts = {
      surnameInfo: NG.parseSurname(raw),
      gender: state.gender,
      length: state.length,
      styles: state.styles.slice(),
      wishes: state.wishes.slice()
    };
    opts.surname = opts.surnameInfo; // 供评分函数读取姓氏声调

    setLoading(true);
    var task;
    if (state.aiOn && state.aiReady) {
      task = callAI(opts, BATCH_SIZE).then(function (names) {
        return { names: names, engine: 'ai' };
      }).catch(function (err) {
        showToast((err && err.message ? err.message : 'AI 服务暂不可用') + '，已用本地灵感为你起名');
        return localBatch(opts);
      });
    } else {
      task = Promise.resolve(localBatch(opts));
    }

    task.then(function (result) {
      state.currentResults = result.names;
      result.names.forEach(function (n) { state.shown.add(n.name); });
      if (state.shown.size > 300) state.shown = new Set(result.names.map(function (n) { return n.name; }));
      var engineLabel = result.engine === 'ai' ? 'AI 创作' : '本地灵感';
      els.resultsTitle.textContent = result.engine === 'ai' ? 'AI 为你创作的名字' : '为你精选的名字';
      els.resultsSub.textContent = describeOpts(opts, engineLabel);
      els.cards.innerHTML = state.currentResults.map(cardHTML).join('');
      els.resultsSection.hidden = false;
      if (!isRefresh) {
        setTimeout(function () {
          els.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
    }).catch(function (err) {
      showFormMsg('生成失败：' + (err && err.message ? err.message : '请稍后重试'));
    }).finally(function () {
      setLoading(false);
    });
  }

  /* ================= 结果渲染 ================= */

  function describeOpts(opts, engineLabel) {
    var g = opts.gender === 'm' ? '男孩' : opts.gender === 'f' ? '女孩' : '不限';
    var l = opts.length === 1 ? '单字名' : '双字名';
    var parts = [opts.surnameInfo.raw + '姓', g, l];
    if (opts.styles.length) parts.push(opts.styles.join(' / '));
    parts.push(engineLabel);
    return parts.join(' · ');
  }

  function cardHTML(item, idx) {
    var faved = isFaved(item.name);
    var charsHtml = (item.chars || []).map(function (ch) {
      return '<li><span class="char-badge" aria-hidden="true">' + escapeHTML(ch.c) + '</span>' +
        '<span class="char-text"><b>' + escapeHTML(ch.c) + '</b>　' + escapeHTML(ch.m) + '</span></li>';
    }).join('');
    var tagsHtml = (item.tags || []).map(function (t) {
      return '<span class="tag">' + escapeHTML(t) + '</span>';
    }).join('');
    var engineTag = item.engine === 'ai'
      ? '<span class="engine-tag ai">AI 创作</span>'
      : '<span class="engine-tag local">本地灵感</span>';

    return '<article class="name-card" style="--i:' + idx + '">' +
      '<div class="card-top">' +
        '<div class="name-main"><h3 class="name-big">' + escapeHTML(item.name) + '</h3>' + engineTag + '</div>' +
        '<div class="score" style="--pct:' + Number(item.score) + '" title="综合评分（满分 99）">' +
          '<span class="score-num">' + escapeHTML(item.score) + '</span><span class="score-label">分</span>' +
        '</div>' +
      '</div>' +
      (item.pinyin ? '<p class="name-py">' + escapeHTML(item.pinyin) + '</p>' : '') +
      (charsHtml ? '<ul class="char-list">' + charsHtml + '</ul>' : '') +
      (item.meaning ? '<p class="meaning">' + escapeHTML(item.meaning) + '</p>' : '') +
      (item.source ? '<p class="source">出处：' + escapeHTML(item.source) + '</p>' : '') +
      (tagsHtml ? '<div class="tags">' + tagsHtml + '</div>' : '') +
      '<div class="card-actions">' +
        '<button type="button" class="act-btn' + (faved ? ' faved' : '') + '" data-action="fav" data-idx="' + idx + '" aria-pressed="' + (faved ? 'true' : 'false') + '">' + (faved ? '★ 已收藏' : '☆ 收藏') + '</button>' +
        '<button type="button" class="act-btn" data-action="copy" data-idx="' + idx + '">复制</button>' +
      '</div>' +
    '</article>';
  }

  function updateFavButton(idx) {
    var item = state.currentResults[idx];
    if (!item) return;
    var btn = els.cards.querySelector('button[data-action="fav"][data-idx="' + idx + '"]');
    if (!btn) return;
    var faved = isFaved(item.name);
    btn.classList.toggle('faved', faved);
    btn.setAttribute('aria-pressed', faved ? 'true' : 'false');
    btn.textContent = faved ? '★ 已收藏' : '☆ 收藏';
  }

  function toggleFavorite(idx) {
    var item = state.currentResults[idx];
    if (!item) return;
    var i = state.favorites.findIndex(function (f) { return f.name === item.name; });
    if (i === -1) {
      state.favorites.unshift({
        name: item.name, pinyin: item.pinyin, score: item.score,
        chars: item.chars, meaning: item.meaning, source: item.source,
        tags: item.tags, engine: item.engine
      });
      showToast('已收藏「' + item.name + '」');
    } else {
      state.favorites.splice(i, 1);
      showToast('已取消收藏「' + item.name + '」');
    }
    saveFavorites();
    updateFavButton(idx);
    renderFavorites();
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) resolve(); else reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      }
      document.body.removeChild(ta);
    });
  }

  function copyItem(idx) {
    var item = state.currentResults[idx];
    if (!item) return;
    var lines = [item.name + (item.pinyin ? '（' + item.pinyin + '）' : '')];
    if (item.meaning) lines.push('寓意：' + item.meaning);
    if (item.source) lines.push('出处：' + item.source);
    lines.push('—— 来自「AI 起名」');
    copyText(lines.join('\n')).then(function () {
      showToast('已复制「' + item.name + '」');
    }, function () {
      showToast('复制失败，请手动选择文字复制');
    });
  }

  function renderFavorites() {
    var has = state.favorites.length > 0;
    els.favoritesSection.hidden = !has;
    els.favList.innerHTML = state.favorites.map(function (f, i) {
      return '<div class="fav-item">' +
        '<div class="fav-info">' +
          '<span class="fav-name">' + escapeHTML(f.name) + '</span>' +
          '<span class="fav-py">' + escapeHTML(f.pinyin || '') + '</span>' +
          '<span class="fav-score">' + escapeHTML(f.score) + ' 分</span>' +
        '</div>' +
        '<button type="button" class="fav-remove" data-fav-idx="' + i + '" aria-label="移除 ' + escapeHTML(f.name) + '">×</button>' +
      '</div>';
    }).join('');
  }

  /* ================= 事件绑定与初始化 ================= */

  function bindEvents() {
    bindSegmented(els.genderGroup, 'gender', function (v) { return v; });
    bindSegmented(els.lengthGroup, 'length', function (v) { return Number(v); });
    renderChips(els.styleChips, NAME_DATA.styles, 'styles');
    renderChips(els.wishChips, NAME_DATA.wishes, 'wishes');

    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      handleGenerate(false);
    });

    els.refreshBtn.addEventListener('click', function () { handleGenerate(true); });

    els.aiToggle.addEventListener('change', function () {
      state.aiOn = !!(els.aiToggle.checked && state.aiReady);
    });

    els.surname.addEventListener('input', function () {
      if (!els.formMsg.hidden) hideFormMsg();
    });

    els.cards.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-action]') : null;
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-idx'));
      var action = btn.getAttribute('data-action');
      if (action === 'fav') toggleFavorite(idx);
      else if (action === 'copy') copyItem(idx);
    });

    els.favList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.fav-remove') : null;
      if (!btn) return;
      var i = Number(btn.getAttribute('data-fav-idx'));
      var removed = state.favorites.splice(i, 1)[0];
      saveFavorites();
      renderFavorites();
      if (removed && state.currentResults.length) {
        state.currentResults.forEach(function (item, idx) {
          if (item.name === removed.name) updateFavButton(idx);
        });
      }
      if (removed) showToast('已取消收藏「' + removed.name + '」');
    });

    els.clearFav.addEventListener('click', function () {
      if (!state.favorites.length) return;
      state.favorites = [];
      saveFavorites();
      renderFavorites();
      state.currentResults.forEach(function (item, idx) {
        if (state.currentResults[idx]) updateFavButton(idx);
      });
      showToast('已清空收藏');
    });
  }

  function init() {
    bindEvents();
    renderFavorites();
    detectAI();
  }

  init();
})();