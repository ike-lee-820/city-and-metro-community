'use strict';
/* 社区改版 · 主菜单云存档入口（只改显示层）
   原版主菜单写着「暂不支持云存档」，这里把提示改为已支持，并在「设置」前插入一个
   「云存档」按钮，直达社区版面板的云存档区块。不触碰玩法、地图数据与存档格式。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var NOTE = '存档保存在本机浏览器；本修改版已支持云存档，点「云存档」生成同步码即可多设备同步。请及时保存游戏并导出备份。';
  var CLOUD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 18h11a3.5 3.5 0 0 0 .4-7 5.5 5.5 0 0 0-10.6-1.2A3.8 3.8 0 0 0 6.5 18z"/><path d="M12 11v5m0 0-2-2m2 2 2-2"/></svg>';
  var CHEV_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

  function openCloud() {
    var P = CM.CommunityPanel;
    if (!P) return;
    if (P.openCloud) P.openCloud(); else P.open();
  }
  function makeButton() {
    var h = CM.U.h;
    return h('button', { class: 'start-btn cm-cloud-entry', type: 'button', onclick: openCloud },
      h('span', { class: 'ico', html: CLOUD_SVG }),
      h('span', { class: 'lb' }, '云存档'),
      h('span', { class: 'ico chev', html: CHEV_SVG }));
  }
  function menuBadge() {
    var b = document.createElement('span');
    b.className = 'cm-menu-badge';
    b.appendChild(document.createTextNode('社区修改版 · 非官方 · '));
    var a = document.createElement('a');
    a.href = 'https://github.com/VinsonFung/city-and-metro';
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('data-no-i18n', ''); a.textContent = '原版';
    b.appendChild(a);
    return b;
  }
  function inject() {
    var menu = document.querySelector('#screen .start-menu') || document.querySelector('.start-menu');
    if (!menu) return;
    // 身份标识放进主菜单自身布局，不使用悬浮层，避免遮住任何按钮。
    if (!menu.querySelector('.cm-menu-badge')) {
      try { menu.insertBefore(menuBadge(), menu.firstChild); } catch (e) {}
    }
    var note = menu.querySelector('.start-save-note .save-note-text > span:not(.ico)');
    // 只在中文界面替换一次；切换语言后交给原版 i18n 用词典翻译，不再回写中文。
    if (note && !note.hasAttribute('data-cm-cloud-note') && (!CM.I18n || CM.I18n.get() === 'zh-CN')) {
      note.setAttribute('data-cm-cloud-note', '1');
      note.textContent = NOTE;
    }
    if (menu.querySelector('.cm-cloud-entry')) return;
    var btns = menu.querySelectorAll(':scope > .start-btn');
    var before = btns.length >= 3 ? btns[2] : null; // 「设置」按钮之前
    try { menu.insertBefore(makeButton(), before); } catch (e) {}
  }

  // showStart 每次都会重建主菜单；包装原型方法，渲染后立即注入。
  var proto = CM.UI && CM.UI.prototype;
  if (proto && proto.showStart && !proto.__cmCloudEntry) {
    var base = proto.showStart;
    proto.showStart = function () {
      var r = base.apply(this, arguments);
      try { inject(); } catch (e) {}
      return r;
    };
    proto.__cmCloudEntry = true;
  }
  // 主菜单只由 showStart 重建；语言切换由原版 i18n 就地翻译，无需常驻 DOM 观察器，
  // 避免游戏运行时每次 UI 刷新都触发额外回调。
  window.addEventListener('metro-ready', function () { inject(); }, { once: true });
})(window.CM);
