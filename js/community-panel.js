'use strict';
/* 社区改版 · 统一设置面板
   把「设备档位 / 语言切换 / 本地资源 / 云存档」集中到一处；不改动原版设置页、UI 结构与游戏逻辑。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var D = CM.DeviceProfile, I = CM.I18nFast, O = CM.OfflineRuntime, C = CM.CloudSave, S = CM.Settings;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function section(title) {
    var box = el('div', 'cm-sec'), h = el('h4', null, title);
    box.appendChild(h); return box;
  }
  function row() { var r = el('div', 'cm-row'); return r; }
  function button(label, cls, fn) {
    var b = el('button', 'cm-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button'; b.addEventListener('click', fn); return b;
  }
  function seg(items, get, set) {
    var wrap = el('div', 'cm-seg'), buttons = [];
    items.forEach(function (it) {
      var b = el('button', null, it[1]); b.type = 'button';
      b.addEventListener('click', function () { set(it[0]); sync(); });
      wrap.appendChild(b); buttons.push([it[0], b]);
    });
    function sync() { var v = get(); buttons.forEach(function (p) { p[1].classList.toggle('on', p[0] === v); }); }
    sync(); wrap.sync = sync; return wrap;
  }

  // 醒目位置声明社区修改版身份
  var badge = el('div', 'cm-badge');
  badge.appendChild(document.createTextNode('社区修改版 · 非官方'));
  var link = el('a', null, '原版');
  link.href = 'https://github.com/VinsonFung/city-and-metro';
  link.target = '_blank'; link.rel = 'noopener noreferrer';
  link.setAttribute('data-no-i18n', '');
  badge.appendChild(document.createTextNode(' · ')); badge.appendChild(link);
  document.body.appendChild(badge);

  var fab = el('button', 'cm-fab', '云存档 · 设置');
  fab.type = 'button'; fab.title = '云存档与社区版设置'; fab.setAttribute('aria-label', '云存档与社区版设置');
  document.body.appendChild(fab);

  var panel = el('div', 'cm-panel'); panel.hidden = true;
  var head = el('div', 'cm-head');
  head.appendChild(el('strong', null, '社区版设置'));
  var close = el('button', 'cm-close'); close.type = 'button'; close.setAttribute('aria-label', '关闭');
  head.appendChild(close); panel.appendChild(head);
  var body = el('div', 'cm-body'); panel.appendChild(body);
  document.body.appendChild(panel);

  // ---- 设备档位 ----
  var sDevice = section('界面档位');
  var dRow = row();
  dRow.appendChild(el('label', null, '设备档位'));
  var dSeg = seg([['auto', '自动'], ['phone', '手机'], ['tablet', '平板'], ['desktop', '电脑']],
    function () { return D ? D.mode() : 'auto'; }, function (v) { if (D) D.set(v); });
  dRow.appendChild(dSeg); sDevice.appendChild(dRow);
  var dNote = el('p', 'cm-note'); sDevice.appendChild(dNote);
  body.appendChild(sDevice);

  // ---- 语言 ----
  var sLang = section('界面语言');
  var lRow = row();
  var lSeg = seg([['zh-CN', '简体中文'], ['zh-TW', '繁体中文'], ['en', 'English']],
    function () { return S ? S.get('language') : 'zh-CN'; },
    function (v) { if (S) S.set('language', v); setTimeout(updateLangNote, 30); });
  lRow.appendChild(lSeg); sLang.appendChild(lRow);
  var lNote = el('p', 'cm-note'); sLang.appendChild(lNote);
  var lRow2 = row();
  lRow2.appendChild(button('预热译文缓存', '', function () {
    if (I) { if (I.prewarmIdle) I.prewarmIdle(function (fn) { setTimeout(fn, 16); }); else I.prewarm(); updateLangNote(); }
  }));
  sLang.appendChild(lRow2);
  body.appendChild(sLang);

  // ---- 本地资源 ----
  var sOffline = section('本地资源与计算');
  var oBar = el('div', 'cm-bar'), oFill = el('i'); oBar.appendChild(oFill); sOffline.appendChild(oBar);
  var oNote = el('p', 'cm-note'); sOffline.appendChild(oNote);
  var oRow = row();
  oRow.appendChild(button('重新同步本地资源', '', function () { if (O) O.retry(); }));
  sOffline.appendChild(oRow);
  body.appendChild(sOffline);

  // ---- 本地存档（桌面端写入用户文件夹） ----
  var sStore = section('本地存档');
  var stNote = el('p', 'cm-note'); sStore.appendChild(stNote);
  var stRow = row();
  stRow.appendChild(button('打开存档文件夹', '', function () {
    var n = window.CMNativeStore;
    if (n && n.openDir) n.openDir(); else setStatus('当前平台没有本地存档文件夹', 'err');
  }));
  sStore.appendChild(stRow);
  body.appendChild(sStore);

  // ---- 云存档 ----
  var sCloud = section('云存档（Cloudflare Worker + D1）');
  var cRow1 = row();
  cRow1.appendChild(el('label', null, '服务地址'));
  var endpoint = el('input', 'cm-input'); endpoint.type = 'url'; endpoint.readOnly = true;
  endpoint.value = C ? C.endpoint : 'https://metro.iobit.de5.net';
  endpoint.title = '域名强制绑定，不能更换';
  endpoint.setAttribute('data-no-i18n', ''); cRow1.appendChild(endpoint); sCloud.appendChild(cRow1);
  sCloud.appendChild(el('p', 'cm-note', '域名强制绑定 metro.iobit.de5.net，不能更换；只需填写同步码。'));
  var cRow2 = row();
  cRow2.appendChild(el('label', null, '同步码'));
  var code = el('input', 'cm-input'); code.type = 'text'; code.setAttribute('data-no-i18n', '');
  cRow2.appendChild(code); sCloud.appendChild(cRow2);
  var cRow3 = row();
  cRow3.appendChild(button('保存同步码', 'primary', function () {
    if (C) C.setConfig({ code: code.value.trim() });
    setStatus('已保存同步码', 'ok');
  }));
  cRow3.appendChild(button('生成新同步码', '', function () {
    if (C) { code.value = C.generateCode(); setStatus('已生成新同步码，请在其他设备填入同一同步码', 'ok'); }
  }));
  cRow3.appendChild(button('复制同步码', '', function () {
    var v = code.value;
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { setStatus('同步码已复制', 'ok'); }, function () { setStatus('复制失败，请手动复制', 'err'); });
    else { code.select(); setStatus('请手动复制同步码', 'ok'); }
  }));
  sCloud.appendChild(cRow3);
  var cRow4 = row();
  var autoBtn = button('自动同步：开', '', function () {
    if (!C) return;
    var next = !C.status().auto; C.setConfig({ auto: next }); autoBtn.textContent = '自动同步：' + (next ? '开' : '关');
  });
  cRow4.appendChild(autoBtn);
  cRow4.appendChild(button('测试连接', '', function () {
    if (!C) return;
    C.health().then(function () { setStatus('连接正常', 'ok'); }, function (e) { setStatus('连接失败：' + e.message, 'err'); });
  }));
  cRow4.appendChild(button('立即同步', 'primary', function () {
    if (!C) return;
    setStatus('同步中…', '');
    C.sync().then(function (r) {
      setStatus('完成 · 上传 ' + r.uploaded + ' / 下载 ' + r.downloaded + ' / 待处理冲突 ' + r.conflicts + (r.errors.length ? ' · ' + r.errors[0] : ''), r.errors.length ? 'err' : 'ok');
      refreshList();
    }, function (e) { setStatus('同步失败：' + e.message, 'err'); });
  }));
  sCloud.appendChild(cRow4);
  var cRow5 = row();
  cRow5.appendChild(button('上传最新本地存档', '', function () {
    if (!C) return;
    var latest = null; try { latest = CM.Save.latest(); } catch (e) {}
    if (!latest) { setStatus('没有本地存档', 'err'); return; }
    C.upload(latest.slotId).then(function () { setStatus('已上传', 'ok'); refreshList(); }, function (e) { setStatus('上传失败：' + e.message, 'err'); });
  }));
  cRow5.appendChild(button('刷新云端列表', '', function () { refreshList(); }));
  sCloud.appendChild(cRow5);
  var statusBox = el('div', 'cm-status'); statusBox.setAttribute('data-no-i18n', ''); sCloud.appendChild(statusBox);
  var list = el('div', 'cm-list'); sCloud.appendChild(list);
  body.appendChild(sCloud);

  var sAbout = section('关于本改版');
  sAbout.appendChild(el('p', 'cm-note', '在原版基础上仅做界面适配、离线资源、语言切换优化与云存档；核心玩法、地图数据与存档格式保持不变。非商业使用，原版版权归 VinsonFung 所有。'));
  body.appendChild(sAbout);

  function setStatus(msg, kind) { statusBox.textContent = msg; statusBox.className = 'cm-status' + (kind ? ' ' + kind : ''); }
  function updateDeviceNote() {
    if (!D) return;
    dNote.textContent = '当前：' + D.get() + '（' + D.input() + '）· 自动档按触控与屏幕短边判定，可手动锁定';
  }
  function updateLangNote() {
    if (!I) return;
    var s = I.stats();
    lNote.textContent = '最近切换 ' + s.applyMs + ' ms · 累计 ' + s.applyCount + ' 次 · 译文缓存 ' +
      (s.live ? s.live.caches.map(function (p) { return p[0] + ':' + p[1]; }).join(' / ') : '—') +
      ' · 词典/模板已' + (s.prewarm ? '预热' : '按需构建');
  }
  function refreshOffline() {
    if (!O) return;
    var p = O.progress();
    oFill.style.width = Math.max(0, Math.min(100, p.percent)) + '%';
    oNote.textContent = p.embedded
      ? '资源已内嵌在安装包，全部模拟与渲染在本地计算，无需联网。'
      : '本地缓存 ' + p.done + '/' + p.total + ' 个资源（' + p.percent + '%）' + (p.failed ? '，失败 ' + p.failed : '') + (p.complete ? ' · 已可完全离线' : p.running ? ' · 后台下载中' : '') + '。地理数据、词典与瓦片计算均在客户端完成。';
  }
  function refreshCloud() {
    if (!C) return;
    var s = C.status();
    endpoint.value = s.endpoint;
    if (document.activeElement !== code) code.value = s.code;
    autoBtn.textContent = '自动同步：' + (s.auto ? '开' : '关');
    if (s.lastError && !statusBox.textContent) setStatus('上次错误：' + s.lastError, 'err');
  }
  function refreshList() {
    if (!C || !C.status().configured) { list.innerHTML = ''; return; }
    C.list().then(function (items) {
      list.innerHTML = '';
      if (!items.length) { list.appendChild(el('p', 'cm-note', '云端暂无存档')); return; }
      items.forEach(function (it) {
        var box = el('div', 'cm-item'), meta = el('div', 'cm-meta');
        meta.appendChild(el('b', null, it.name || it.slotId));
        meta.appendChild(el('small', null, (it.map || '') + ' · ' + new Date(it.savedAt || 0).toLocaleString() + ' · ' + Math.round((it.size || 0) / 1024) + ' KB'));
        box.appendChild(meta);
        box.appendChild(button('下载', '', function () {
          C.download(it.slotId).then(function () { setStatus('已导入为新的本地存档', 'ok'); }, function (e) { setStatus('下载失败：' + e.message, 'err'); });
        }));
        box.appendChild(button('删除', 'danger', function () {
          C.remove(it.slotId).then(function () { refreshList(); }, function (e) { setStatus('删除失败：' + e.message, 'err'); });
        }));
        list.appendChild(box);
      });
    }, function (e) { list.innerHTML = ''; list.appendChild(el('p', 'cm-note', '读取云端列表失败：' + e.message)); });
  }
  function updateStoreNote() {
    var dir = '', backend = '浏览器存储';
    try { backend = CM.Save.backend(); dir = CM.Save.saveDir() || ''; } catch (e) {}
    stNote.textContent = '存档后端：' + backend + (dir ? ' · 位置：' + dir : ' · 由浏览器按站点保存');
  }
  function open() { panel.hidden = false; updateDeviceNote(); updateLangNote(); refreshOffline(); refreshCloud(); refreshList(); updateStoreNote(); }
  function openCloud() {
    open();
    try {
      var target = sCloud.getBoundingClientRect(), box = body.getBoundingClientRect();
      body.scrollTop += target.top - box.top - 6;
      code.focus({ preventScroll: true });
    } catch (e) {}
  }
  function closePanel() { panel.hidden = true; }
  fab.addEventListener('click', function () { panel.hidden ? open() : closePanel(); });
  close.addEventListener('click', closePanel);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) closePanel(); });

  window.addEventListener('cm:devicechange', function () { updateDeviceNote(); dSeg.sync(); });
  window.addEventListener('cm:offlineprogress', refreshOffline);
  window.addEventListener('cm:cloudstatus', refreshCloud);

  CM.CommunityPanel = {
    open: open, openCloud: openCloud, close: closePanel, toggle: function () { panel.hidden ? open() : closePanel(); },
    refreshOffline: refreshOffline, refreshCloud: refreshCloud, refreshList: refreshList
  };
  updateDeviceNote(); updateLangNote(); refreshOffline(); refreshCloud(); updateStoreNote();
})(window.CM);
