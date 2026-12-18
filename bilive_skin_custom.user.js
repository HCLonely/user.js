// ==UserScript==
// @name         bilibili直播自定义皮肤背景
// @namespace    http://tampermonkey.net/
// @version      2.1.7
// @description  自定义bilibili直播的皮肤和背景，仅自己可见！
// @author       HCLonely
// @include      /^https?:\/\/live.bilibili.com\/(blanc\/)?[\d]+/
// @run-at       document-end
// @connect      api.live.bilibili.com
// @connect      *
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @require      https://cdn.jsdelivr.net/npm/jquery@3.4.0/dist/jquery.min.js
// @homepage     https://blog.hclonely.com/posts/578f9be7/
// @supportURL   https://blog.hclonely.com/posts/578f9be7/
// @updateURL    https://github.com/HCLonely/user.js/raw/master/bilive_skin_custom.user.js
// ==/UserScript==

(function () {
  'use strict';

  const skinConfig = Object.prototype.toString.call(GM_getValue('skinConfig')) === '[object Object]' ? GM_getValue('skinConfig') : { 0: { id: 0, skin_name: '默认' } };
  let selectedSkin = GM_getValue('selectedSkin') || 0;
  let customedBgimg = GM_getValue('customedBgimg') || 0;
  const backgroundStyle = document.createElement('style');
  let backgroundBlobUrl = null;
  let backgroundRequestId = 0;
  let selectedSkinConfig = {};
  if (selectedSkin !== 0 && skinConfig[selectedSkin]) {
    selectedSkinConfig = preProcessing(skinConfig[selectedSkin].skin_config, selectedSkin === -1);
    generateStyle();
  }
  if (customedBgimg) {
    changeBackgroundImage(customedBgimg);
  }

  const init = setInterval(() => {
    const header = document.querySelector('.header-right');
    if (!header) {
      return;
    }
    clearInterval(init);
    $('#skin-css').remove();
    header.insertAdjacentHTML('afterbegin', `
      <div data-v-1f05a10d="" class="skin-custom-btn">
        <button data-v-edc440c6="" data-v-1f05a10d="" id="skin-setting-icon" class="danmu-block-icon live-skin-main-text skin-custom"
          type="button" aria-label="自定义皮肤" aria-haspopup="dialog" aria-controls="skin-setting-div" aria-expanded="false">
          <svg width="22" height="22" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <title class="skin-custom">自定义皮肤</title>
            <path d="M37 22V37M11 37V44H37V37M11 37H4V22C4 19 6 15.5 9 13C12 10.5 16 10 16 10L24 18M11 37V22M37 37H44V22C44 19 42 15.5 39 13C36 10.5 32 10 32 10L24 18M24 18V27" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M9 13C12 10.5 16 10 16 10L24 18L32 10C32 10 36 10.5 39 13L41 8.5L39 4H9L7 8.5L9 13Z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>`);
    setupSkinPanel(document.getElementById('skin-setting-icon'));
    updateSkinConfig(Math.max(...Object.keys(skinConfig)) + 1);
  }, 200);

  // 初始列表、接口追加和自定义保存共用同一行模板。名称按文本插入。
  const renderSkin = (config) => {
    const list = document.getElementById('skin-container');
    const id = Number(config.id);
    const row = document.createElement('label');
    row.className = 'skin-option';
    row.innerHTML = `
      <input type="radio" name="bilive-custom-skin" value="${id}">
      <span><small>${id}</small><span></span></span>`;
    row.querySelector('input').checked = id === selectedSkin;
    row.querySelector('span span').textContent = config.skin_name;
    row.title = config.skin_name;
    if (id < 0) {
      list.querySelector(`input[value="${id}"]`)?.parentElement.remove();
      list.prepend(row);
    } else {
      list.append(row);
    }
  };

  const setupSkinPanel = (icon) => {
    const panel = document.createElement('div');
    panel.id = 'skin-setting-div';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'skin-panel-title');
    panel.innerHTML = `
      <div class="skin-panel-body">
        <div class="skin-panel-heading">
          <strong id="skin-panel-title">直播间外观</strong>
          <button type="button" class="skin-close" aria-label="关闭">×</button>
        </div>
        <div class="skin-panel-heading">
          <label for="skin-bg-url">背景图</label>
          <small>输入 0 恢复默认</small>
        </div>
        <form class="skin-background">
          <input id="skin-bg-url" class="background-custom" type="text" placeholder="粘贴图片链接" maxlength="2000">
          <button class="change-bgimg" type="submit">更换</button>
        </form>
        <div id="skin-list-title">皮肤</div>
        <div id="skin-container" role="radiogroup" aria-labelledby="skin-list-title"></div>
        <button type="button" class="custom-skin">自定义皮肤</button>
      </div>`;
    document.body.append(panel);
    const list = panel.querySelector('#skin-container');
    const background = panel.querySelector('.background-custom');
    const apply = panel.querySelector('.change-bgimg');
    Object.values(skinConfig).forEach(renderSkin);

    const cancelPreview = () => {
      if (selectedSkin === 0) {
        $('#custom-skin').remove();
      } else {
        generateStyle();
      }
    };

    let frame;
    const close = () => {
      cancelAnimationFrame(frame);
      if (!editor.hidden) {
        cancelPreview();
      }
      panel.classList.remove('is-open');
      icon.setAttribute('aria-expanded', 'false');
      if (panel.contains(document.activeElement)) {
        icon.focus({ preventScroll: true });
      }
    };

    // 面板脱离旧控制栏，按视口坐标定位。只在展开时跟随页头滚动和布局变化。
    const position = () => {
      const rect = icon.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const top = rect.bottom + 10;
      if (!rect.width || rect.bottom <= 0 || top >= window.innerHeight || rect.right <= 0 || rect.left >= width) {
        close();
        return;
      }
      const center = rect.left + (rect.width / 2);
      const left = Math.max(10, Math.min(center - (panel.offsetWidth / 2), width - panel.offsetWidth - 10));
      panel.style.setProperty('--skin-top', `${top}px`);
      panel.style.left = `${left}px`;
      panel.style.setProperty('--skin-anchor', `${center - left}px`);
      frame = requestAnimationFrame(position);
    };

    icon.addEventListener('click', (event) => {
      if (panel.classList.contains('is-open')) {
        close();
        return;
      }
      showSettings();
      background.value = customedBgimg || '';
      apply.disabled = !background.value;
      settings.scrollTop = 0;
      panel.classList.add('is-open');
      icon.setAttribute('aria-expanded', 'true');
      position();
      if (event.detail === 0) {
        background.focus({ preventScroll: true });
      }
      const selected = list.querySelector('input:checked');
      if (selected) {
        list.scrollTop = selected.parentElement.offsetTop - ((list.clientHeight - selected.parentElement.offsetHeight) / 2);
      }
    });
    panel.querySelector('.skin-close').addEventListener('click', close);
    document.addEventListener('click', (event) => {
      if (panel.classList.contains('is-open') && !panel.contains(event.target) && !icon.contains(event.target)) {
        close();
      }
    }, true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && panel.classList.contains('is-open')) {
        close();
      }
    });

    background.addEventListener('input', () => {
      apply.disabled = !background.value.trim();
    });
    panel.querySelector('.skin-background').addEventListener('submit', (event) => {
      event.preventDefault();
      const url = background.value.trim();
      if (!url) {
        return;
      }
      customedBgimg = url === '0' ? 0 : url;
      GM_setValue('customedBgimg', customedBgimg);
      changeBackgroundImage(customedBgimg);
    });
    list.addEventListener('change', (event) => {
      selectSkin(Number(event.target.value));
    });

    // 编辑器与列表共用图标下方的面板，不依赖直播间的播放器结构。
    const settings = panel.querySelector('.skin-panel-body');
    const edit = panel.querySelector('.custom-skin');
    const editor = createSkinEditor(panel);
    const showSettings = () => {
      editor.hidden = true;
      settings.hidden = false;
      panel.setAttribute('aria-labelledby', 'skin-panel-title');
    };
    edit.addEventListener('click', () => {
      editor.elements.themeName.value = selectedSkin === -1 ? skinConfig[-1].skin_name : '自定义';
      for (const input of editor.querySelectorAll('.skin-config-custom')) {
        input.value = selectedSkinConfig[input.name] || '';
      }
      settings.hidden = true;
      editor.hidden = false;
      panel.setAttribute('aria-labelledby', 'skin-editor-title');
      editor.scrollTop = 0;
      editor.elements.themeName.focus({ preventScroll: true });
    });
    editor.querySelector('.skin-back').addEventListener('click', () => {
      cancelPreview();
      showSettings();
      edit.focus({ preventScroll: true });
    });
    editor.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = editor.elements.themeName.value.trim();
      if (!name) {
        editor.elements.themeName.focus();
        return;
      }
      const values = Object.fromEntries(new FormData(editor));
      delete values.themeName;
      skinConfig[-1] = { id: -1, skin_name: name, skin_config: values };
      GM_setValue('skinConfig', skinConfig);
      selectSkin(-1);
      renderSkin(skinConfig[-1]);
      showSettings();
      list.scrollTop = 0;
      list.querySelector('input:checked').focus({ preventScroll: true });
    });
  };

  const selectSkin = (id) => {
    selectedSkin = id;
    if (id === 0) {
      selectedSkinConfig = {};
      $('#custom-skin').remove();
    } else {
      selectedSkinConfig = preProcessing(skinConfig[id].skin_config, id === -1);
      generateStyle();
    }
    GM_setValue('selectedSkin', id);
  };

  const createSkinEditor = (panel) => {
    const fields = {
      mainText: '主要文字',
      normalText: '普通文字',
      highlightContent: '高亮颜色',
      border: '边框颜色',
      headInfoBgPic: '顶部背景',
      giftControlBgPic: '礼物栏背景',
      rankListBgPic: '排行榜背景'
    };
    const editor = document.createElement('form');
    editor.className = 'skin-panel-body skin-editor';
    editor.hidden = true;
    editor.innerHTML = `
      <div class="skin-panel-heading">
        <strong id="skin-editor-title">自定义皮肤</strong>
        <button type="button" class="skin-back">返回</button>
      </div>
      <label>皮肤名称<input name="themeName" class="skin-name-custom" maxlength="2000" required></label>
      ${Object.entries(fields).map(([name, label]) => `
        <label>${label}
          <input class="skin-config-custom" name="${name}" data-name="${name}" maxlength="2000"
            placeholder="${name.endsWith('BgPic') ? '图片链接' : '#RRGGBB'}">
        </label>`)
    .join('')}
      <div class="skin-actions">
        <button type="button" class="change-skin">预览</button>
        <button type="submit" class="save-skin">保存并应用</button>
      </div>`;
    panel.append(editor);
    for (const input of editor.querySelectorAll('.skin-config-custom')) {
      input.addEventListener('focus', () => toggleHighlightElement(input.name, true));
      input.addEventListener('blur', () => toggleHighlightElement(input.name, false));
    }
    editor.querySelector('.change-skin').addEventListener('click', () => {
      generateStyle(preProcessing(Object.fromEntries(new FormData(editor)), true));
    });
    return editor;
  };

  function updateSkinConfig(id) {
    GM_xmlhttpRequest({
      url: `https://api.live.bilibili.com/room/v1/Skin/info?skin_platform=web&skin_version=1&id=${id}`,
      methon: 'get',
      responseType: 'json',
      onload: (data) => {
        if (data.response.code === 0 && !Array.isArray(data.response.data)) {
          const skinData = data.response.data;
          skinData.skin_config = JSON.parse(skinData.skin_config);
          skinConfig[skinData.id] = skinData;
          GM_setValue('skinConfig', skinConfig);
          renderSkin(skinData);
          updateSkinConfig(id + 1);
        }
      }
    });
  }
  function changeBackgroundImage(url) {
    // 页面可能晚于图片请求才渲染背景，也会在切换布局时替换背景节点。
    // 保留独立的样式规则，让 WebP 和普通图片层始终使用同一张图。
    backgroundRequestId += 1;
    const requestId = backgroundRequestId;
    const apply = (blob) => {
      if (requestId !== backgroundRequestId) {
        return;
      }
      if (backgroundBlobUrl) {
        URL.revokeObjectURL(backgroundBlobUrl);
        backgroundBlobUrl = null;
      }
      if (!url) {
        backgroundStyle.remove();
        return;
      }
      if (blob) {
        backgroundBlobUrl = URL.createObjectURL(blob);
      }
      backgroundStyle.textContent = `
        #room-background-vm .room-bg, [role="img.webp"] {
          background-image: url("${CSS.escape(backgroundBlobUrl || url)}") !important;
        }`;
      if (!backgroundStyle.isConnected) {
        document.head.append(backgroundStyle);
      }
    };

    if (!url || /^(data:image\/|blob:)/i.test(url)) {
      apply();
      return;
    }
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      responseType: 'blob',
      timeout: 15000,
      onload: (data) => apply(data.status === 200 ? data.response : null),
      onerror: () => apply(),
      ontimeout: () => apply()
    });
  }

  function preProcessing(config, isCustom = false) {
    // 接口的八位色值是 AARRGGBB，编辑器展示和保存的已经是 CSS 的 RRGGBBAA。
    const color = (value = '') => {
      if (!isCustom && /^#[\da-f]{8}$/i.test(value)) {
        return `#${value.slice(3)}${value.slice(1, 3)}`;
      }
      return value;
    };
    const highlightContent = color(config.highlightContent);
    return {
      mainText: color(config.mainText),
      normalText: color(config.normalText),
      highlightContent,
      highlightContentHover: highlightContent.replace(/^(#[\da-f]{6})[\da-f]{2}$/i, '$1cc'),
      border: color(config.border),
      headInfoBgPic: config.headInfoBgPic,
      giftControlBgPic: config.giftControlBgPic,
      rankListBgPic: config.rankListBgPic
    };
  }
  function toggleHighlightElement(name, show = true) {
    switch (name) {
    case 'mainText':
      $('.live-skin-coloration-area .live-skin-main-text,.live-skin-coloration-area .week-icon').toggleClass('bilive-skin-highlight', show);
      break;
    case 'normalText':
      $('.live-skin-coloration-area .live-skin-normal-text,.live-skin-coloration-area .live-skin-normal-a-text').toggleClass('bilive-skin-highlight', show);
      break;
    case 'highlightContent':
      $('.live-skin-coloration-area .live-skin-highlight-text,.live-skin-coloration-area .live-skin-highlight-bg,.live-skin-coloration-area .live-skin-highlight-border,.live-skin-coloration-area .live-skin-highlight-button-bg.bl-button--primary:not(:disabled)').toggleClass('bilive-skin-highlight', show);
      break;
    case 'border':
      $('.live-skin-coloration-area .live-skin-separate-border,.live-skin-coloration-area .live-skin-separate-area').toggleClass('bilive-skin-highlight', show);
      break;
    case 'headInfoBgPic':
      $('#head-info-vm').toggleClass('bilive-skin-highlight', show);
      break;
    case 'giftControlBgPic':
      $('#gift-control-vm').toggleClass('bilive-skin-highlight', show);
      break;
    case 'rankListBgPic':
      $('#rank-list-vm,#rank-list-ctnr-box,#chat-control-panel-vm').toggleClass('bilive-skin-highlight', show);
      break;
    default:
      break;
    }
  }
  function generateStyle(config = selectedSkinConfig) {
    const {
      mainText,
      normalText,
      highlightContent,
      highlightContentHover,
      border,
      headInfoBgPic,
      giftControlBgPic,
      rankListBgPic
    } = config;
    const skinCss = `
    .live-skin-coloration-area .live-skin-main-text {
      color: ${mainText} !important;
      fill: ${mainText} !important;
    }

    .live-skin-coloration-area .live-skin-main-a-text:link,.live-skin-coloration-area .live-skin-main-a-text:visited {
      color: ${mainText} !important;
    }

    .live-skin-coloration-area .week-icon {
      color: ${mainText} !important;
      border-color: ${mainText} !important;
    }

    .live-skin-coloration-area .live-skin-main-a-text:hover,.live-skin-coloration-area .live-skin-main-a-text:active {
      color: ${mainText} !important;
    }

    .live-skin-coloration-area .live-skin-normal-text {
      color: ${normalText} !important;
    }

    .live-skin-coloration-area .live-skin-normal-a-text {
      color: ${normalText} !important;
    }

    .live-skin-coloration-area .live-skin-normal-a-text:link,.live-skin-coloration-area .live-skin-normal-a-text:visited {
      color: ${normalText} !important;
    }

    .live-skin-coloration-area .live-skin-normal-a-text:hover,.live-skin-coloration-area .live-skin-normal-a-text:active {
      color: ${highlightContent} !important;
    }

    .live-skin-coloration-area .live-skin-highlight-text {
      color: ${highlightContent} !important;
    }

    .live-skin-coloration-area .live-skin-highlight-bg {
      background-color: ${highlightContent} !important;
    }

    .live-skin-coloration-area .live-skin-highlight-border {
      border-color: ${highlightContent} !important;
    }

    .live-skin-coloration-area .live-skin-highlight-button-bg.bl-button--primary:not(:disabled) {
      background-color: ${highlightContent};
    }

    .live-skin-coloration-area .live-skin-highlight-button-bg.bl-button--primary:hover:not(:disabled) {
      background-color: ${highlightContentHover};
    }

    .live-skin-coloration-area .live-skin-highlight-button-bg.bl-button--primary:active:not(:disabled) {
      background-color: ${highlightContentHover};
    }

    .live-skin-coloration-area .live-skin-separate-border {
      border-color: ${border} !important;
    }

    .live-skin-coloration-area .live-skin-separate-area {
      background-color: ${border} !important;
    }

    .live-skin-coloration-area .live-skin-separate-area-hover:hover {
      background-color: ${border} !important;
    }

    .live-skin-coloration-area .live-skin-button-text:not(:disabled) {
      color: rgb(201, 204, 208) !important;
      fill: rgb(201, 204, 208) !important;
    }

    #head-info-vm {
      background-image: url("${headInfoBgPic}");
    }

    #gift-control-vm {
      background-image: url("${giftControlBgPic}");
    }

    #rank-list-vm,#rank-list-ctnr-box {
      background-image: url("${rankListBgPic}");
    }

    #chat-control-panel-vm {
      background-image: url("${rankListBgPic}");
    }

    .supportWebp #head-info-vm {
      background-image: url("${headInfoBgPic}@90q.webp");
    }

    .supportWebp #gift-control-vm {
      background-image: url("${giftControlBgPic}@90q.webp");
    }

    .supportWebp #rank-list-vm,.supportWebp #rank-list-ctnr-box {
      background-image: url("${rankListBgPic}@90q.webp");
    }

    .supportWebp #chat-control-panel-vm {
      background-image: url("${rankListBgPic}@90q.webp");
    }

    #head-info-vm,#gift-control-vm {
      border: none !important;
        padding: 1px;
    }

    #aside-area-vm {
      border: none !important;
    }

    #rank-list-vm,#rank-list-ctnr-box {
      background-repeat: no-repeat;
        background-size: 100% auto;
    }

    #chat-control-panel-vm {
      background-repeat: no-repeat;
        background-size: 100% auto;
        background-position: bottom left;
    }
    `;
    $('#custom-skin').remove();
    $('<style>', { id: 'custom-skin' }).text(skinCss)
      .appendTo('head');
  }
  const style = `
  .skin-custom-btn {
    display: inline-block;
    width: 24px;
    height: 24px;
    cursor: pointer;
    margin-left: 4px;
  }
  #skin-setting-icon {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }
  #skin-setting-icon:hover, #skin-setting-icon[aria-expanded="true"] {
    background: rgba(255, 255, 255, .2);
  }
  #skin-setting-div {
    --skin-blue: #00aeec;
    --skin-blue-hover: #0099d2;
    --skin-ink: #002c46;
    --skin-accent: #00688e;
    --skin-tint: #e0f6ff;
    --skin-tip: clamp(16px, var(--skin-anchor), 100% - 16px);
    position: fixed;
    top: var(--skin-top);
    z-index: 999999999;
    width: min(320px, 100vw - 20px);
    border-radius: 16px;
    background: #fff;
    color: #20394a;
    box-shadow: 0 8px 36px rgba(0, 70, 110, .19), 0 0 0 1px rgba(0, 174, 236, .14);
    font: 14px/1.5 system-ui, "Microsoft YaHei", sans-serif;
    text-align: left;
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
    transform-origin: var(--skin-tip) top;
    transform: translateY(-6px) scale(.97);
    transition: opacity .15s, transform .18s ease-out, visibility 0s .18s;
  }
  #skin-setting-div.is-open {
    transition-delay: 0s;
    visibility: visible;
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
  #skin-setting-div::before {
    content: "";
    position: absolute;
    top: -5px;
    left: var(--skin-tip);
    width: 12px;
    height: 12px;
    background: var(--skin-blue);
    transform: translateX(-50%) rotate(45deg);
    border-radius: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    #skin-setting-div { transition: none; }
  }
  #skin-setting-div * {
    box-sizing: border-box;
  }
  #skin-setting-div .skin-panel-body {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - var(--skin-top) - 10px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 16px 18px 18px;
    border-radius: inherit;
  }
  #skin-setting-div .skin-panel-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  #skin-setting-div .skin-panel-heading:first-child {
    position: sticky;
    top: -16px;
    z-index: 1;
    margin: -16px -18px 16px;
    padding: 12px 18px;
    background: var(--skin-blue);
    color: #fff;
  }
  #skin-panel-title, #skin-editor-title {
    font-size: 17px;
    font-weight: 650;
  }
  #skin-setting-div small {
    color: #526e7e;
    font-size: 12px;
    font-weight: 400;
  }
  #skin-setting-div button, #skin-bg-url, #skin-setting-div .skin-editor input {
    margin: 0;
    padding: 0 14px;
    height: 36px;
    border: 0;
    border-radius: 9px;
    font: inherit;
  }
  #skin-setting-div button {
    color: #fff;
    background: var(--skin-blue);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    flex: none;
  }
  #skin-setting-div button:hover {
    background: var(--skin-blue-hover);
  }
  #skin-setting-div button:disabled {
    background: #e8f3f9;
    color: #526e7e;
    cursor: not-allowed;
  }
  #skin-setting-div .skin-close {
    width: 28px;
    height: 28px;
    padding: 0;
    background: transparent;
    color: inherit;
    font-size: 22px;
    line-height: 1;
  }
  #skin-setting-div .skin-close:hover, #skin-setting-div .skin-back:hover {
    background: rgba(0, 80, 136, .18);
  }
  #skin-setting-div .skin-background {
    display: flex;
    gap: 8px;
    margin: 8px 0 16px;
  }
  #skin-bg-url, #skin-setting-div .skin-editor input {
    flex: 1;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid #c8e2ee;
    background: #f5fbfe;
    color: inherit;
    font-size: 13px;
  }
  #skin-setting-div input::placeholder {
    color: #526e7e;
    opacity: 1;
  }
  #skin-setting-div :focus-visible {
    outline: 2px solid var(--skin-blue);
    outline-offset: 1px;
  }
  #skin-setting-div .skin-panel-heading :focus-visible {
    outline-color: var(--skin-ink);
  }
  #skin-container {
    position: relative;
    max-height: 200px;
    min-height: 40px;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin: 8px 0 14px;
    scrollbar-width: thin;
    scrollbar-color: #a4def3 transparent;
  }
  #skin-setting-div .skin-option {
    display: flex;
    align-items: center;
    position: relative;
    cursor: pointer;
  }
  #skin-setting-div .skin-option > span {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 10px;
    height: 40px;
    padding: 0 36px 0 10px;
    border-radius: 8px;
  }
  #skin-setting-div .skin-option small {
    min-width: 22px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  #skin-setting-div .skin-option span span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  #skin-setting-div .skin-option input {
    position: absolute;
    right: 10px;
    margin: 0;
    width: 16px;
    height: 16px;
    accent-color: var(--skin-blue);
    cursor: pointer;
  }
  #skin-setting-div .skin-option:hover > span {
    background: #f0faff;
  }
  #skin-setting-div .skin-option input:checked + span {
    background: var(--skin-tint);
    color: var(--skin-blue);
    font-weight: 600;
  }
  #skin-setting-div .skin-option input:checked + span small {
    color: inherit;
  }
  #skin-setting-div .change-skin {
    color: var(--skin-accent);
    background: var(--skin-tint);
    border: 1px solid #7fd7f6;
  }
  #skin-setting-div .change-skin:hover {
    background: #c5efff;
  }
  #skin-setting-div .skin-panel-body[hidden] {
    display: none;
  }
  #skin-setting-div .skin-editor {
    margin: 0;
    gap: 10px;
  }
  #skin-setting-div .skin-editor .skin-panel-heading {
    margin-bottom: 4px;
  }
  #skin-setting-div .skin-editor label {
    display: grid;
    grid-template-columns: 5em minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }
  #skin-setting-div .skin-editor input {
    width: 100%;
  }
  #skin-setting-div .skin-actions {
    display: grid;
    grid-template-columns: 2fr 3fr;
    gap: 10px;
    margin-top: 6px;
  }
  #skin-setting-div .skin-back {
    height: 28px;
    background: transparent;
    color: inherit;
    padding: 0 6px;
  }
  .bilive-skin-highlight {
    outline: 2px solid #00aeec !important;
  }
  .header-right {
    margin-right: 15px;
  }
  `;
  GM_addStyle(style);
}());
