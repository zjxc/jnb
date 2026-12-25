import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readText(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function extractHtmlScripts(htmlPath) {
  const html = readText(htmlPath);
  const matches = [...html.matchAll(/<script\s+src="([^"]+)"/g)];
  return matches.map(match => match[1]);
}

function createFakeDom({ url = 'https://example.com/', windowFocused = true } = {}) {
  const parsedUrl = new URL(url);

  class FakeEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.bubbles = Boolean(init.bubbles);
      this.cancelable = Boolean(init.cancelable);
      this.key = init.key;
      this.code = init.code;
      this.keyCode = init.keyCode;
      this.which = init.which;
      this.button = init.button;
      this.buttons = init.buttons;
      this.relatedTarget = init.relatedTarget ?? null;
      this.defaultPrevented = false;
      this._stopped = false;
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopPropagation() {
      this._stopped = true;
    }
  }

  class FakeClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    add(...names) {
      for (const name of names) {
        if (name) this._set.add(name);
      }
      this._sync();
    }
    remove(...names) {
      for (const name of names) this._set.delete(name);
      this._sync();
    }
    toggle(name, force) {
      const shouldAdd = typeof force === 'boolean' ? force : !this._set.has(name);
      if (shouldAdd) this._set.add(name);
      else this._set.delete(name);
      this._sync();
      return shouldAdd;
    }
    contains(name) {
      return this._set.has(name);
    }
    setFromString(str) {
      this._set = new Set(String(str || '').trim().split(/\s+/).filter(Boolean));
    }
    toString() {
      return [...this._set].join(' ');
    }
    _sync() {
      this._el._className = this.toString();
    }
  }

  class FakeElement {
    constructor(tagName, attrs = {}) {
      this.tagName = tagName.toUpperCase();
      this.attributes = new Map();
      this.children = [];
      this.parentElement = null;
      this.style = {};
      this.dataset = {};
      this.classList = new FakeClassList(this);
      this._className = '';
      this._textContent = '';
      this._value = '';
      this.disabled = false;
      this.readOnly = false;
      this.hidden = false;
      this.required = false;
      this.type = '';
      this.id = '';
      this.name = '';
      this.placeholder = '';
      this.title = '';
      this.href = '';
      this.target = '';
      this.rel = '';
      this.label = '';
      this._visible = true;
      this._listeners = new Map();
      this._onClick = null;

      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class' || k === 'className') this.className = v;
        else if (k === 'textContent') this._textContent = v;
        else if (k === 'visible') this._visible = v;
        else if (k === 'value') this._value = v;
        else if (k in this) {
          this[k] = v;
          if (typeof v === 'string') this.attributes.set(k, v);
        } else {
          this.attributes.set(k, String(v));
        }
      }
    }

    get className() {
      return this._className;
    }
    set className(val) {
      this._className = String(val || '');
      this.classList.setFromString(this._className);
    }

    get value() {
      return this._value;
    }
    set value(val) {
      this._value = String(val ?? '');
    }

    get textContent() {
      if (this.children.length === 0) return this._textContent;
      return this._textContent + this.children.map(c => c.textContent).join('');
    }
    set textContent(val) {
      this._textContent = String(val ?? '');
      this.children = [];
    }

    get innerText() {
      return this.textContent;
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }

    get options() {
      return this.querySelectorAll('option');
    }

    get selectedOptions() {
      return this.options.filter(opt => opt.value === this.value);
    }

    getAttribute(name) {
      if (name === 'id') return this.id || null;
      if (name === 'name') return this.name || null;
      if (name === 'placeholder') return this.placeholder || null;
      if (name === 'title') return this.title || null;
      if (name === 'type') return this.type || null;
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    setAttribute(name, value) {
      const str = String(value);
      this.attributes.set(name, str);
      if (name === 'id') this.id = str;
      if (name === 'placeholder') this.placeholder = str;
      if (name === 'title') this.title = str;
      if (name === 'type') this.type = str;
    }

    append(...nodes) {
      for (const node of nodes) {
        if (node.parentElement) node.remove();
        node.parentElement = this;
        this.children.push(node);
      }
      notifyObservers();
    }

    replaceChildren(...nodes) {
      for (const child of this.children) child.parentElement = null;
      this.children = [];
      this.append(...nodes);
    }

    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
      notifyObservers();
    }

    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }

    getClientRects() {
      let cur = this;
      while (cur) {
        if (!cur._visible || cur.hidden || cur.style.display === 'none') return [];
        cur = cur.parentElement;
      }
      return [{ width: 100, height: 30 }];
    }

    checkVisibility() {
      return this.getClientRects().length > 0 && this.style.visibility !== 'hidden';
    }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
      let cur = this;
      while (cur) {
        const list = [...(cur._listeners.get(event.type) || [])];
        for (const fn of list) fn(event);
        if (!event.bubbles || event._stopped) break;
        cur = cur.parentElement;
      }
      return !event.defaultPrevented;
    }

    focus() {
      const prev = doc.activeElement;
      doc.activeElement = this;
      if (windowFocused && prev !== this) {
        if (prev && prev !== doc.body && prev !== doc.documentElement) {
          prev.dispatchEvent(new FakeEvent('blur'));
        }
        this.dispatchEvent(new FakeEvent('focus'));
      }
    }

    blur() {
      const wasActive = doc.activeElement === this;
      if (wasActive) doc.activeElement = doc.body;
      if (windowFocused && wasActive) {
        this.dispatchEvent(new FakeEvent('blur'));
      }
    }

    click() {
      if (this._onClick) this._onClick(this);
      this.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    }

    matches(selectorList) {
      return selectorList.split(',').some(sel => matchesComplexSelector(this, sel.trim()));
    }

    closest(selectorList) {
      let cur = this;
      while (cur) {
        if (cur.matches(selectorList)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    querySelector(selectorList) {
      return this.querySelectorAll(selectorList)[0] || null;
    }

    querySelectorAll(selectorList) {
      const results = [];
      const walk = node => {
        for (const child of node.children) {
          if (child.matches(selectorList)) results.push(child);
          walk(child);
        }
      };
      walk(this);
      return results;
    }
  }

  function matchesSimpleSelector(el, simple) {
    if (!simple) return false;
    let remaining = simple;

    const notMatches = [];
    remaining = remaining.replace(/:not\(([^)]+)\)/g, (_, inner) => {
      notMatches.push(inner.trim());
      return '';
    });

    for (const excluded of notMatches) {
      if (matchesSimpleSelector(el, excluded)) return false;
    }

    const attrs = [];
    remaining = remaining.replace(/\[([^\]]+)\]/g, (_, content) => {
      attrs.push(content.trim());
      return '';
    });

    const tokens = remaining.match(/(?:^[a-zA-Z0-9_-]+)|(?:[.#][a-zA-Z0-9_-]+)/g) || [];
    for (const token of tokens) {
      if (token.startsWith('#')) {
        if (el.id !== token.slice(1)) return false;
      } else if (token.startsWith('.')) {
        if (!el.classList.contains(token.slice(1))) return false;
      } else {
        if (el.tagName !== token.toUpperCase()) return false;
      }
    }

    for (const attrExpr of attrs) {
      const match = /^([a-zA-Z0-9_-]+)(?:(\*?=)"([^"]*)"(?:\s+([iI]))?)?$/.exec(attrExpr);
      if (!match) return false;
      const [, attrName, op, expected, flag] = match;
      const actual = attrName === 'readonly'
        ? (el.readOnly ? '' : null)
        : attrName === 'disabled'
          ? (el.disabled ? '' : null)
          : el.getAttribute(attrName);
      if (actual === null || actual === undefined) return false;
      if (op === '=') {
        if (flag ? actual.toLowerCase() !== expected.toLowerCase() : actual !== expected) return false;
      } else if (op === '*=') {
        if (flag ? !actual.toLowerCase().includes(expected.toLowerCase()) : !actual.includes(expected)) return false;
      }
    }

    return true;
  }

  function matchesComplexSelector(el, selector) {
    const parts = selector.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return false;
    if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
    let cur = el.parentElement;
    for (let i = parts.length - 2; i >= 0; i -= 1) {
      while (cur && !matchesSimpleSelector(cur, parts[i])) {
        cur = cur.parentElement;
      }
      if (!cur) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  const observers = new Set();
  function notifyObservers() {
    for (const obs of [...observers]) obs._trigger();
  }

  class FakeMutationObserver {
    constructor(cb) {
      this._cb = cb;
    }
    observe() {
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
    _trigger() {
      queueMicrotask(() => {
        if (observers.has(this)) this._cb([]);
      });
    }
  }

  let panelFocused = windowFocused;
  const doc = {
    documentElement: new FakeElement('html'),
    body: new FakeElement('body'),
    activeElement: null,
    _listeners: new Map(),
    hasFocus() {
      return panelFocused;
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    getElementById(id) {
      return this.documentElement.querySelector(`#${id}`);
    },
    querySelector(sel) {
      return this.documentElement.querySelector(sel);
    },
    querySelectorAll(sel) {
      return this.documentElement.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    },
    dispatchEvent(event) {
      for (const fn of this._listeners.get(event.type) || []) fn(event);
    }
  };
  doc.documentElement.append(doc.body);
  doc.activeElement = doc.body;

  const messageListeners = [];
  const storageData = {};
  const storageListeners = [];
  const installedListeners = [];
  const startupListeners = [];
  const actionClickedListeners = [];
  const tabActivatedListeners = [];
  const tabUpdatedListeners = [];
  const windowFocusListeners = [];
  const windowRemovedListeners = [];
  const sidePanelCalls = { setPanelBehavior: [], open: [] };
  let activeTab = { id: 1, url, windowId: 100, active: true };
  let closeCount = 0;
  let runtimeSendHandler = null;
  let fetchHandler = null;

  const chrome = {
    runtime: {
      lastError: null,
      getURL(p) {
        return `chrome-extension://test/${p}`;
      },
      onInstalled: {
        addListener(fn) {
          installedListeners.push(fn);
        }
      },
      onStartup: {
        addListener(fn) {
          startupListeners.push(fn);
        }
      },
      onMessage: {
        addListener(fn) {
          messageListeners.push(fn);
        }
      },
      sendMessage(msg, cb) {
        if (typeof runtimeSendHandler === 'function') {
          Promise.resolve(runtimeSendHandler(msg)).then(res => cb && cb(res));
        } else if (cb) {
          cb({ success: false, offline: true, error: 'mock offline' });
        }
      }
    },
    action: {
      onClicked: {
        addListener(fn) {
          actionClickedListeners.push(fn);
        }
      }
    },
    sidePanel: {
      setPanelBehavior(behavior) {
        sidePanelCalls.setPanelBehavior.push(behavior);
        return Promise.resolve();
      },
      open(options) {
        sidePanelCalls.open.push(options);
        return Promise.resolve();
      }
    },
    storage: {
      local: {
        get(keys, cb) {
          if (typeof keys === 'string') {
            cb({ [keys]: storageData[keys] });
          } else if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) out[k] = storageData[k];
            cb(out);
          } else {
            cb({ ...storageData });
          }
        },
        set(values, cb) {
          Object.assign(storageData, values);
          if (cb) cb();
        },
        remove(keys, cb) {
          for (const k of Array.isArray(keys) ? keys : [keys]) delete storageData[k];
          if (cb) cb();
        }
      },
      onChanged: {
        addListener(fn) {
          storageListeners.push(fn);
        }
      }
    },
    tabs: {
      query(queryInfo, cb) {
        cb([{ ...activeTab }]);
      },
      sendMessage(tabId, msg, cb) {
        cb({ success: true, filled: [], missing: [], reminder: '' });
      },
      onActivated: {
        addListener(fn) {
          tabActivatedListeners.push(fn);
        }
      },
      onUpdated: {
        addListener(fn) {
          tabUpdatedListeners.push(fn);
        }
      }
    },
    windows: {
      getCurrent(cb) {
        cb({ id: 100 });
      },
      create(opts, cb) {
        if (cb) cb({ id: 200 });
      },
      onFocusChanged: {
        addListener(fn) {
          windowFocusListeners.push(fn);
        }
      },
      onRemoved: {
        addListener(fn) {
          windowRemovedListeners.push(fn);
        }
      }
    }
  };

  const winListeners = new Map();
  const win = {
    location: {
      href: parsedUrl.href,
      hostname: parsedUrl.hostname,
      pathname: parsedUrl.pathname,
      hash: parsedUrl.hash,
      search: parsedUrl.search
    },
    document: doc,
    chrome,
    Event: FakeEvent,
    FocusEvent: FakeEvent,
    MouseEvent: FakeEvent,
    PointerEvent: FakeEvent,
    KeyboardEvent: FakeEvent,
    MutationObserver: FakeMutationObserver,
    URL,
    URLSearchParams,
    Blob,
    AbortController,
    fetch(input, init) {
      if (typeof fetchHandler === 'function') return fetchHandler(input, init);
      return Promise.reject(new Error('mock fetch offline'));
    },
    console,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      if (event.type === 'blur') panelFocused = false;
      if (event.type === 'focus') panelFocused = true;
      for (const fn of winListeners.get(event.type) || []) fn(event);
    },
    setTimeout(fn, delay, ...args) {
      const timer = setTimeout(fn, delay, ...args);
      if (delay >= 5000 && typeof timer.unref === 'function') timer.unref();
      return timer;
    },
    clearTimeout,
    setInterval(fn, delay, ...args) {
      const timer = setInterval(fn, delay, ...args);
      if (typeof timer.unref === 'function') timer.unref();
      return timer;
    },
    clearInterval,
    queueMicrotask,
    confirm: () => true,
    close: () => {
      closeCount += 1;
    },
    getComputedStyle(el) {
      return { visibility: el.style.visibility || 'visible' };
    }
  };
  win.window = win;
  win.globalThis = win;

  function loadScripts(scriptPaths) {
    const context = vm.createContext(win);
    for (const relPath of scriptPaths) {
      const code = readText(relPath);
      vm.runInContext(code, context, { filename: relPath });
    }
    return context;
  }

  async function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      if (messageListeners.length === 0) {
        reject(new Error('No chrome.runtime.onMessage listener registered'));
        return;
      }
      let settled = false;
      const done = response => {
        if (!settled) {
          settled = true;
          resolve(response);
        }
      };
      const listener = messageListeners[0];
      const keepAlive = listener(message, {}, done);
      if (keepAlive === false && !settled) {
        resolve(undefined);
      }
    });
  }

  return {
    win,
    doc,
    chrome,
    storageData,
    FakeElement,
    loadScripts,
    sendRuntimeMessage,
    messageListeners,
    sidePanelCalls,
    installedListeners,
    startupListeners,
    actionClickedListeners,
    tabActivatedListeners,
    tabUpdatedListeners,
    windowRemovedListeners,
    setActiveTab(next) {
      activeTab = { ...activeTab, ...next };
    },
    setRuntimeSendHandler(fn) {
      runtimeSendHandler = fn;
    },
    setFetchHandler(fn) {
      fetchHandler = fn;
    },
    getCloseCount() {
      return closeCount;
    }
  };
}

test('manifest.json 结构、脚本路径、域名权限与银行配置完全一致', () => {
  const manifest = JSON.parse(readText('manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.content_scripts.length, 4);
  assert.ok(manifest.permissions.includes('sidePanel'), 'permissions 缺少 sidePanel');
  assert.ok(manifest.host_permissions.includes('http://127.0.0.1/*'), 'host_permissions 缺少本机 OCR 服务权限');
  assert.equal(manifest.action.default_popup, undefined, '应使用侧边栏展开而非默认弹窗');
  assert.equal(manifest.side_panel?.default_path, 'popup.html');
  assert.equal(manifest.background?.service_worker, 'background.js');
  assert.ok(fs.existsSync(path.join(ROOT, manifest.background.service_worker)), '缺少 background.js');

  const popupScripts = extractHtmlScripts('popup.html');
  const editScripts = extractHtmlScripts('edit.html');

  for (const script of [...popupScripts, ...editScripts]) {
    assert.ok(fs.existsSync(path.join(ROOT, script)), `缺少脚本文件: ${script}`);
  }

  for (const entry of manifest.content_scripts) {
    assert.ok(entry.js.includes('shared/ocr-client.js'), '每个银行内容脚本都应注入 shared/ocr-client.js');
    for (const script of entry.js) {
      assert.ok(fs.existsSync(path.join(ROOT, script)), `manifest 引用的脚本不存在: ${script}`);
    }
  }

  // 加载所有银行 config.js 并核对 manifest host_permissions 与 content_scripts 覆盖率
  const env = createFakeDom();
  const bankConfigScripts = popupScripts.filter(s => s.startsWith('banks/') || s === 'shared/bank-registry.js');
  env.loadScripts(bankConfigScripts);

  const banks = env.win.JNB.listBanks();
  assert.deepEqual(plain(banks.map(b => b.key)), ['icbc', 'bankcomm', 'psbc', 'hxb']);

  const hostPermissionHosts = new Set(
    manifest.host_permissions.map(pattern => new URL(pattern.replace(/\*$/, '')).hostname)
  );
  const contentScriptHosts = new Set(
    manifest.content_scripts.flatMap(entry =>
      entry.matches.map(pattern => new URL(pattern.replace(/\*$/, '')).hostname)
    )
  );

  for (const bank of banks) {
    assert.ok(bank.label.length > 0);
    assert.ok(bank.hosts.length > 0);
    assert.ok(bank.links.length > 0);
    assert.ok(bank.branches.length > 0);
    for (const host of bank.hosts) {
      assert.ok(hostPermissionHosts.has(host), `host_permissions 缺少 ${host}`);
      assert.ok(contentScriptHosts.has(host), `content_scripts 缺少 ${host}`);
    }
  }

  // 每个银行的 content_scripts 只注入该银行自身的脚本
  for (const entry of manifest.content_scripts) {
    const bankScripts = entry.js.filter(s => s.startsWith('banks/'));
    const bankFolders = new Set(bankScripts.map(s => s.split('/')[1]));
    assert.equal(bankFolders.size, 1, `content_scripts 条目不应混入多个银行模块: ${entry.js.join(', ')}`);
  }
});

test('shared/storage.js 资料归一化兼容已注册银行、旧字段与未知银行键', () => {
  const env = createFakeDom();
  env.loadScripts([
    'shared/bank-registry.js',
    'banks/icbc/config.js',
    'banks/bankcomm/config.js',
    'banks/psbc/config.js',
    'banks/hxb/config.js',
    'shared/storage.js'
  ]);

  const normalized = env.win.JNB.storage.normalizeProfile({
    userName: ' 张三 ',
    idCard: '32060219900101123x',
    phone: ' 13800138000 ',
    district: ' 崇川区 ',
    appointmentQuantity: '8',
    appointmentDate: '2027-01-06',
    appointmentBranch: '旧版支行',
    branches: {
      icbc: ' 南通人民路支行 ',
      ccb: ' 未来扩展支行 '
    }
  });

  assert.equal(normalized.userName, '张三');
  assert.equal(normalized.idCard, '32060219900101123X');
  assert.equal(normalized.phone, '13800138000');
  assert.equal(normalized.appointmentQuantity, 8);
  assert.equal(normalized.legacyBranch, '旧版支行');
  assert.deepEqual(plain(normalized.branches), {
    icbc: '南通人民路支行',
    bankcomm: '',
    psbc: '',
    hxb: '',
    ccb: '未来扩展支行'
  });
});

test('工商银行独立模块：按 manifest 隔离加载并完成表单回填', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const icbcEntry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('icbc.com.cn')));
  const env = createFakeDom({ url: 'https://jnb.icbc.com.cn/ICBCCOINWEBPC/#/order' });
  const { FakeElement, doc } = env;

  const custName = new FakeElement('input', { id: 'custName' });
  const paperNum = new FakeElement('input', { id: 'paperNum' });
  const mobileno = new FakeElement('input', { id: 'mobileno' });
  const bankSite = new FakeElement('select', { id: 'bankSite' });
  bankSite.append(
    new FakeElement('option', { value: '', textContent: '请选择网点' }),
    new FakeElement('option', { value: '001', textContent: '南通人民路支行' })
  );
  const quantity = new FakeElement('select', { id: 'exchangeQuanlity' });
  quantity.append(
    new FakeElement('option', { value: '', textContent: '请选择' }),
    new FakeElement('option', { value: '10', textContent: '10枚' })
  );
  const exchangeTime = new FakeElement('select', { id: 'exchangeTime' });
  exchangeTime.append(
    new FakeElement('option', { value: '', textContent: '请选择日期' }),
    new FakeElement('option', { value: '2027-01-06', textContent: '2027年01月06日' })
  );
  doc.body.append(custName, paperNum, mobileno, bankSite, quantity, exchangeTime);

  env.loadScripts(icbcEntry.js);
  assert.deepEqual(plain(env.win.JNB.listBanks().map(b => b.key)), ['icbc']);

  // 银行不匹配时拒绝执行
  const mismatch = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'psbc',
    profile: {}
  });
  assert.equal(mismatch.success, false);

  const response = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'icbc',
    profile: {
      userName: '张三',
      idCard: '32060219900101123X',
      phone: '13800138000',
      district: '崇川区',
      appointmentQuantity: 10,
      appointmentDate: '2027-01-06',
      branches: { icbc: '南通人民路支行' }
    }
  });

  assert.equal(response.success, true);
  assert.equal(response.bankName, '工商银行');
  assert.equal(response.branchStatus, 'selected');
  assert.equal(response.dateStatus, 'selected');
  assert.deepEqual(plain(response.missing), []);
  assert.equal(custName.value, '张三');
  assert.equal(paperNum.value, '32060219900101123X');
  assert.equal(mobileno.value, '13800138000');
  assert.equal(bankSite.value, '001');
  assert.equal(quantity.value, '10');
  assert.equal(exchangeTime.value, '2027-01-06');
});

test('邮储银行独立模块：使用专属 .e-select-* 下拉适配完成联动回填', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const psbcEntry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('psbc.com')));
  const env = createFakeDom({ url: 'https://pbank.psbc.com/perbank/commemorativeCoinMake.gate' });
  const { FakeElement, doc } = env;

  const name = new FakeElement('input', { id: 'name' });
  const idNo = new FakeElement('input', { id: 'idNo' });
  const phone = new FakeElement('input', { id: 'phone' });
  const num = new FakeElement('input', { id: 'num' });

  const dropdownList = new FakeElement('div', { className: 'e-select-list', visible: false });
  function makeCustomSelect(cls, options) {
    const trigger = new FakeElement('div', { className: cls, textContent: '请选择' });
    trigger._onClick = () => {
      dropdownList._visible = true;
      dropdownList.replaceChildren(...options.map(label => {
        const item = new FakeElement('div', { className: 'e-select-list-item', textContent: label });
        item._onClick = () => {
          trigger.textContent = label;
          dropdownList._visible = false;
        };
        return item;
      }));
    };
    return trigger;
  }

  const province = makeCustomSelect('e-select-province', ['江苏省', '浙江省']);
  const city = makeCustomSelect('e-select-city', ['南通市', '南京市']);
  const country = makeCustomSelect('e-select-country', ['崇川区', '海门区']);
  const branchWrap = new FakeElement('div', { id: 'branchSelect' });
  const branch = makeCustomSelect('e-select-branch', ['南通市姚港路支行', '南通市人民西路支行']);
  branchWrap.append(branch);
  const dateWrap = new FakeElement('div', { id: 'edateSelect' });
  const edate = makeCustomSelect('e-select-edate', ['2027-01-06', '2027-01-07']);
  dateWrap.append(edate);

  doc.body.append(name, idNo, phone, province, city, country, branchWrap, num, dateWrap, dropdownList);

  env.loadScripts(psbcEntry.js);
  const response = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'psbc',
    profile: {
      userName: '李四',
      idCard: '320602199202021234',
      phone: '13900139000',
      district: '',
      appointmentQuantity: 5,
      appointmentDate: '2027-01-06',
      branches: { psbc: '南通市姚港路支行' }
    }
  });

  assert.equal(response.success, true);
  assert.equal(response.bankName, '邮储银行');
  assert.equal(response.branchStatus, 'selected');
  assert.equal(response.dateStatus, 'selected');
  assert.deepEqual(plain(response.missing), []);
  assert.equal(province.textContent, '江苏省');
  assert.equal(city.textContent, '南通市');
  assert.equal(country.textContent, '崇川区');
  assert.equal(branch.textContent, '南通市姚港路支行');
  assert.equal(edate.textContent, '2027-01-06');
  assert.equal(num.value, '5');
});

test('交通银行独立模块：非预约页拦截、2027 单页表单与旧多步个人信息页回填', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const bankcommEntry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('95559.com.cn')));

  // 1. 非预约页应提示进入预约表单
  const wrongPageEnv = createFakeDom({
    url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/home'
  });
  wrongPageEnv.loadScripts(bankcommEntry.js);
  const wrongResp = await wrongPageEnv.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'bankcomm',
    profile: { userName: '王五', branches: { bankcomm: '南通分行营业部' } }
  });
  assert.equal(wrongResp.success, false);
  assert.match(wrongResp.message, /请进入交行纪念币预约表单后再填写/);

  // 2. 2027 单页预约表单
  const env = createFakeDom({
    url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order-coins'
  });
  const { FakeElement, doc } = env;

  const menu = new FakeElement('div', { className: 'el-select-dropdown', visible: false });
  doc.body.append(menu);

  function addSelect(placeholder, options) {
    const wrap = new FakeElement('div', { className: 'el-select' });
    const input = new FakeElement('input', { placeholder });
    input._onClick = () => {
      menu._visible = true;
      menu.replaceChildren(...options.map(({ label, fullText }) => {
        const opt = new FakeElement('div', { className: 'el-select-dropdown__item' });
        const span = new FakeElement('span', { title: label, textContent: fullText || label });
        opt.append(span);
        opt._onClick = () => {
          input.value = label;
          menu._visible = false;
        };
        return opt;
      }));
    };
    wrap.append(input);
    doc.body.append(wrap);
    return input;
  }

  const provInput = addSelect('请选择省', [{ label: '江苏省' }]);
  const cityInput = addSelect('请选择市', [{ label: '南通市' }]);
  const distInput = addSelect('请选择区', [{ label: '崇川区' }]);
  const branchInput = addSelect('请选择预约兑换的网点', [
    { label: '南通分行营业部', fullText: '南通分行营业部 剩余 200' }
  ]);

  function addDetailRow(labelText, valueText) {
    const row = new FakeElement('div', { className: 'el-form-item' });
    row.append(
      new FakeElement('label', { className: 'el-form-item__label', textContent: labelText }),
      new FakeElement('div', { className: 'el-form-item__content', textContent: valueText })
    );
    doc.body.append(row);
  }
  addDetailRow('网点地址', '江苏省南通市崇川区人民中路78号');
  addDetailRow('网点可预约数量', '200');

  function addFieldRow(labelText, input) {
    const row = new FakeElement('div', { className: 'el-form-item' });
    row.append(
      new FakeElement('label', { className: 'el-form-item__label', textContent: labelText }),
      input
    );
    doc.body.append(row);
    return input;
  }

  const nameWrap = new FakeElement('div', { className: 'rarewords-input' });
  const nameInput = new FakeElement('input', { role: 'textbox' });
  nameWrap.append(nameInput);
  addFieldRow('客户姓名', nameWrap);

  const idInput = addFieldRow('证件号码', new FakeElement('input', { placeholder: '请输入证件号码' }));
  const phoneInput = addFieldRow('手机号码', new FakeElement('input', { placeholder: '请输入手机号码' }));
  const qtyInput = addFieldRow('预约数量', new FakeElement('input', { placeholder: '请输入预约数量' }));

  const dateEditor = new FakeElement('div', { className: 'el-date-editor' });
  const dateInput = new FakeElement('input', { placeholder: '请选择兑换日期' });
  const datePanel = new FakeElement('div', { className: 'el-date-picker', visible: false });
  dateInput.addEventListener('focus', () => {
    datePanel._visible = true;
  });
  dateInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      datePanel._visible = false;
      dateInput.blur();
    }
  });
  dateEditor.append(dateInput);
  addFieldRow('兑换日期', dateEditor);
  doc.body.append(datePanel);

  addFieldRow('附加码', new FakeElement('input', { placeholder: '请输入附加码' }));
  addFieldRow('短信验证码', new FakeElement('input', { placeholder: '请输入短信验证码' }));

  env.loadScripts(bankcommEntry.js);
  const resp = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'bankcomm',
    profile: {
      userName: '王五',
      idCard: '320602199303031234',
      phone: '13700137000',
      district: '崇川区',
      appointmentQuantity: 10,
      appointmentDate: '2027-01-06',
      branches: { bankcomm: '南通分行营业部' }
    }
  });

  assert.equal(resp.success, true);
  assert.equal(resp.bankName, '交通银行');
  assert.equal(resp.branchStatus, 'selected');
  assert.equal(resp.dateStatus, 'selected');
  assert.equal(resp.stepStatus, 'complete');
  assert.deepEqual(plain(resp.missing), []);
  assert.equal(provInput.value, '江苏省');
  assert.equal(cityInput.value, '南通市');
  assert.equal(distInput.value, '崇川区');
  assert.equal(branchInput.value, '南通分行营业部');
  assert.equal(nameInput.value, '王五');
  assert.equal(idInput.value, '320602199303031234');
  assert.equal(phoneInput.value, '13700137000');
  assert.equal(qtyInput.value, '10');
  assert.equal(dateInput.value, '2027-01-06');

  // 3. 旧多步流程：仅个人信息步骤
  const legacyEnv = createFakeDom({
    url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order'
  });
  const { FakeElement: LF, doc: lDoc } = legacyEnv;
  const lName = new LF('input', { placeholder: '请输入客户姓名' });
  const lId = new LF('input', { placeholder: '请输入证件号码' });
  const lPhone = new LF('input', { placeholder: '请输入手机号码' });
  lDoc.body.append(lName, lId, lPhone);

  legacyEnv.loadScripts(bankcommEntry.js);
  const legacyResp = await legacyEnv.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'bankcomm',
    profile: {
      userName: '周七',
      idCard: '320602199505051234',
      phone: '13500135000',
      appointmentQuantity: 10,
      branches: { bankcomm: '南通分行营业部' }
    }
  });
  assert.equal(legacyResp.success, true);
  assert.equal(legacyResp.branchStatus, 'step-complete');
  assert.deepEqual(plain(legacyResp.missing), []);
  assert.equal(lName.value, '周七');
  assert.equal(lId.value, '320602199505051234');
  assert.equal(lPhone.value, '13500135000');
});

test('交通银行独立模块：弹窗占焦导致页面失焦时仍能触发省/市懒加载与日期面板聚焦', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const bankcommEntry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('95559.com.cn')));
  const env = createFakeDom({
    url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order-coins',
    windowFocused: false
  });
  const { FakeElement, doc } = env;

  const eventLog = [];

  function addElSelect(placeholder, { loadOn = 'focus', options = [], initiallyOpenEmpty = false, onSelect } = {}) {
    const wrapper = new FakeElement('div', { className: 'el-select' });
    const caret = new FakeElement('i', { className: initiallyOpenEmpty ? 'el-select__caret is-reverse' : 'el-select__caret' });
    const input = new FakeElement('input', {
      placeholder,
      readonly: 'readonly',
      'aria-expanded': initiallyOpenEmpty ? 'true' : 'false'
    });
    const menu = new FakeElement('div', { className: 'el-select-dropdown', visible: initiallyOpenEmpty });
    const empty = new FakeElement('p', { className: 'el-select-dropdown__empty', textContent: '无数据' });
    menu.append(empty);

    let loaded = false;
    const renderOptions = () => {
      if (loaded) return;
      loaded = true;
      setTimeout(() => {
        menu.replaceChildren(...options.map(item => {
          const li = new FakeElement('li', { className: 'el-select-dropdown__item', textContent: item.display });
          const span = new FakeElement('span', { title: item.label, textContent: item.display });
          li.replaceChildren(span);
          li._onClick = () => {
            input.value = item.label;
            menu._visible = false;
            input.setAttribute('aria-expanded', 'false');
            caret.classList.remove('is-reverse');
            if (onSelect) onSelect(item);
          };
          return li;
        }));
      }, 15);
    };

    input.addEventListener('focus', () => {
      eventLog.push(`${placeholder}:focus`);
      if (loadOn === 'focus') renderOptions();
    });
    wrapper.addEventListener('mousedown', () => {
      eventLog.push(`${placeholder}:mousedown`);
      if (loadOn === 'mousedown') renderOptions();
    });

    // 模拟 Element UI toggleMenu：点击切换可见状态并调用 input.focus()（失焦标签页下原生 focus 不触发事件）
    input._onClick = () => {
      const nextOpen = !menu._visible;
      menu._visible = nextOpen;
      input.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      if (nextOpen) {
        caret.classList.add('is-reverse');
        input.focus();
      } else {
        caret.classList.remove('is-reverse');
      }
    };

    wrapper.append(input, caret);
    doc.body.append(wrapper, menu);
    return { input, menu };
  }

  function addFieldRow(labelText, control) {
    const item = new FakeElement('div', { className: 'el-form-item' });
    const label = new FakeElement('label', { className: 'el-form-item__label', textContent: labelText });
    const content = new FakeElement('div', { className: 'el-form-item__content' });
    content.append(control);
    item.append(label, content);
    doc.body.append(item);
    return content;
  }

  const addrVal = new FakeElement('div', { textContent: '' });
  const quotaVal = new FakeElement('div', { textContent: '' });
  addFieldRow('网点地址', addrVal);
  addFieldRow('网点可预约数量', quotaVal);

  // 模拟省下拉框：点击仅展开“无数据”，只有 focus 事件真正触发时才异步加载省份列表
  const { input: provInput } = addElSelect('请选择省', {
    loadOn: 'focus',
    options: [{ label: '江苏省', display: '江苏省' }, { label: '浙江省', display: '浙江省' }]
  });
  // 模拟市下拉框：依赖 mousedown 懒加载
  const { input: cityInput } = addElSelect('请选择市', {
    loadOn: 'mousedown',
    options: [{ label: '南通市', display: '南通市' }]
  });
  // 模拟区下拉框：已提前展开但显示“无数据”，靠补发 focus 加载
  const { input: distInput } = addElSelect('请选择区', {
    loadOn: 'focus',
    initiallyOpenEmpty: true,
    options: [{ label: '崇川区', display: '崇川区' }]
  });
  const { input: branchInput } = addElSelect('请选择预约兑换的网点', {
    loadOn: 'focus',
    options: [{ label: '南通分行营业部', display: '南通分行营业部 剩余 200' }],
    onSelect: () => {
      addrVal.textContent = '江苏省南通市崇川区人民中路78号';
      quotaVal.textContent = '200';
    }
  });

  const nameInput = new FakeElement('input', { placeholder: '请输入客户姓名' });
  const idInput = new FakeElement('input', { placeholder: '请输入证件号码' });
  const phoneInput = new FakeElement('input', { placeholder: '请输入手机号码' });
  const qtyInput = new FakeElement('input', { placeholder: '请输入预约数量' });
  addFieldRow('客户姓名', nameInput);
  addFieldRow('证件号码', idInput);
  addFieldRow('手机号码', phoneInput);
  addFieldRow('预约数量', qtyInput);

  const dateEditor = new FakeElement('div', { className: 'el-date-editor' });
  const dateInput = new FakeElement('input', { placeholder: '请选择兑换日期' });
  const datePanel = new FakeElement('div', { className: 'el-date-picker', visible: false });
  dateInput.addEventListener('focus', () => {
    datePanel._visible = true;
  });
  dateInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.keyCode === 13) {
      datePanel._visible = false;
      dateInput.blur();
    }
  });
  dateEditor.append(dateInput);
  addFieldRow('兑换日期', dateEditor);
  doc.body.append(datePanel);

  addFieldRow('附加码', new FakeElement('input', { placeholder: '请输入附加码' }));
  addFieldRow('短信验证码', new FakeElement('input', { placeholder: '请输入短信验证码' }));

  env.loadScripts(bankcommEntry.js);
  const resp = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'bankcomm',
    profile: {
      userName: '赵六',
      idCard: '320602199404041234',
      phone: '13600136000',
      district: '崇川区',
      appointmentQuantity: 10,
      appointmentDate: '2027-01-06',
      branches: { bankcomm: '南通分行营业部' }
    }
  });

  assert.equal(resp.success, true);
  assert.equal(resp.branchStatus, 'selected');
  assert.equal(resp.dateStatus, 'selected');
  assert.deepEqual(plain(resp.missing), []);
  assert.equal(provInput.value, '江苏省');
  assert.equal(cityInput.value, '南通市');
  assert.equal(distInput.value, '崇川区');
  assert.equal(branchInput.value, '南通分行营业部');
  assert.equal(dateInput.value, '2027-01-06');
  assert.ok(eventLog.includes('请选择省:focus'));
  assert.ok(eventLog.includes('请选择市:mousedown'));
  assert.ok(eventLog.includes('请选择区:focus'));
});

test('华夏银行独立模块：通过通用字段匹配回填并跳过验证码输入框', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const hxbEntry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('hxb.com.cn')));
  const env = createFakeDom({ url: 'https://jnb.hxb.com.cn/zjyw/p/index.html?publish_channel_id=006#/' });
  const { FakeElement, doc } = env;

  const name = new FakeElement('input', { placeholder: '请输入客户姓名' });
  const idCard = new FakeElement('input', { placeholder: '请输入身份证号码' });
  const phone = new FakeElement('input', { placeholder: '请输入手机号码' });
  const captcha = new FakeElement('input', { placeholder: '请输入图形验证码' });
  const branch = new FakeElement('select', { 'aria-label': '预约网点' });
  branch.append(
    new FakeElement('option', { value: '', textContent: '请选择' }),
    new FakeElement('option', { value: 'hxb1', textContent: '南通分行营业部' })
  );
  const qty = new FakeElement('input', { placeholder: '请输入预约数量' });
  const date = new FakeElement('input', { type: 'date', placeholder: '兑换日期' });
  doc.body.append(name, idCard, phone, captcha, branch, qty, date);

  env.loadScripts(hxbEntry.js);
  const resp = await env.sendRuntimeMessage({
    action: 'fillAppointment',
    bankKey: 'hxb',
    profile: {
      userName: '赵六',
      idCard: '320602199404041234',
      phone: '13600136000',
      district: '崇川区',
      appointmentQuantity: 10,
      appointmentDate: '2027-01-07',
      branches: { hxb: '南通分行营业部' }
    }
  });

  assert.equal(resp.success, true);
  assert.equal(resp.bankName, '华夏银行');
  assert.equal(resp.branchStatus, 'selected');
  assert.equal(resp.dateStatus, 'selected');
  assert.deepEqual(plain(resp.missing), []);
  assert.equal(captcha.value, '');
  assert.equal(branch.value, 'hxb1');
  assert.equal(date.value, '2027-01-07');
});

test('popup.js 与 edit.js 动态读取银行注册中心渲染入口链接与网点选择器', async () => {
  const popupHtml = readText('popup.html');
  assert.ok(!popupHtml.includes('app-header'), 'popup.html 不应再包含上方标题栏');
  assert.ok(!popupHtml.includes('pinPanel'), 'popup.html 不应再包含固定按钮');
  assert.ok(!popupHtml.includes('请打开四家预约页面'), 'popup.html 不应包含提示语');
  assert.ok(!readText('popup.js').includes('请打开四家预约页面'), 'popup.js 不应包含提示语');
  assert.match(popupHtml, /<section class="section profile-section"[\s\S]*?<div class="section-heading">[\s\S]*?id="addProfile"[\s\S]*?<\/div>/);

  // Popup / Side Panel
  const popupEnv = createFakeDom({ url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order' });
  const { FakeElement: PF, doc: pDoc } = popupEnv;
  const ids = [
    'addProfile', 'editProfile', 'deleteProfile', 'profileSelect',
    'profileSummary', 'activeBank', 'fillButton', 'status',
    'bankLinks', 'importData', 'exportData', 'importFile'
  ];
  for (const id of ids) pDoc.body.append(new PF('div', { id }));

  popupEnv.loadScripts(extractHtmlScripts('popup.html'));
  pDoc.dispatchEvent(new popupEnv.win.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 20));

  const links = pDoc.getElementById('bankLinks').querySelectorAll('a');
  assert.equal(links.length, 4);
  assert.deepEqual(links.map(a => a.textContent), ['工商银行', '交通银行', '邮储银行', '华夏银行']);
  assert.equal(pDoc.getElementById('activeBank').textContent, '交通银行');
  assert.equal(pDoc.getElementById('activeBank').hidden, false);

  // Edit
  const editEnv = createFakeDom({ url: 'chrome-extension://test/edit.html?mode=add' });
  const { FakeElement: EF, doc: eDoc } = editEnv;
  const editIds = [
    'profileForm', 'dialogTitle', 'userName', 'idCard', 'phone', 'district',
    'appointmentQuantity', 'appointmentDate', 'branchFields',
    'formError', 'cancelEdit', 'closeEditor'
  ];
  for (const id of editIds) eDoc.body.append(new EF('div', { id }));

  editEnv.loadScripts(extractHtmlScripts('edit.html'));
  eDoc.dispatchEvent(new editEnv.win.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 20));

  const selects = eDoc.getElementById('branchFields').querySelectorAll('select');
  assert.deepEqual(selects.map(s => s.id), ['branch-icbc', 'branch-bankcomm', 'branch-psbc', 'branch-hxb']);
});

test('background.js 与侧边栏：右侧展开、切换标签实时识别银行、非银行页隐藏提示文字', async () => {
  // 1. background.js 配置点击插件图标直接从右侧展开侧边栏
  const bgEnv = createFakeDom();
  bgEnv.loadScripts(['background.js']);
  assert.ok(bgEnv.sidePanelCalls.setPanelBehavior.some(b => b.openPanelOnActionClick === true));
  assert.equal(bgEnv.installedListeners.length, 1);
  assert.equal(bgEnv.startupListeners.length, 1);
  bgEnv.actionClickedListeners[0]({ windowId: 77 });
  assert.deepEqual(plain(bgEnv.sidePanelCalls.open), [{ windowId: 77 }]);

  // 2. Side Panel 切换标签页时实时识别银行并在非银行页隐藏银行徽标
  const panelEnv = createFakeDom({ url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order' });
  const { FakeElement: PF, doc: pDoc } = panelEnv;
  panelEnv.storageData.profiles = [{
    id: 'p1',
    userName: '张三',
    idCard: '320602199001011234',
    phone: '13800138000',
    appointmentQuantity: 10,
    branches: { bankcomm: '南通分行营业部', icbc: '南通崇川支行营业室' }
  }];
  const ids = [
    'addProfile', 'editProfile', 'deleteProfile', 'profileSelect',
    'profileSummary', 'activeBank', 'fillButton', 'status',
    'bankLinks', 'importData', 'exportData', 'importFile'
  ];
  for (const id of ids) pDoc.body.append(new PF('div', { id }));

  panelEnv.loadScripts(extractHtmlScripts('popup.html'));
  pDoc.dispatchEvent(new panelEnv.win.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 20));

  const activeBank = pDoc.getElementById('activeBank');
  const fillButton = pDoc.getElementById('fillButton');
  assert.equal(activeBank.textContent, '交通银行');
  assert.equal(activeBank.hidden, false);
  assert.equal(fillButton.disabled, false);

  // 切换标签页到工商银行：实时更新识别结果
  panelEnv.setActiveTab({ id: 2, url: 'https://jnb.icbc.com.cn/ICBCCOINWEBPC/#/amountQuery', windowId: 100 });
  for (const fn of panelEnv.tabActivatedListeners) fn({ tabId: 2, windowId: 100 });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(activeBank.textContent, '工商银行');
  assert.equal(activeBank.hidden, false);
  assert.equal(fillButton.disabled, false);

  // 切换到非银行页面：隐藏徽标且不显示提示文字，禁用一键填写
  panelEnv.setActiveTab({ id: 3, url: 'https://example.com/', windowId: 100 });
  for (const fn of panelEnv.tabActivatedListeners) fn({ tabId: 3, windowId: 100 });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(activeBank.textContent, '');
  assert.equal(activeBank.hidden, true);
  assert.equal(fillButton.disabled, true);
  assert.equal(panelEnv.getCloseCount(), 0);
});

test('edit.js 校验不通过时在输入框内靠右展示红色提示且仍允许保存', async () => {
  const editHtml = readText('edit.html');
  assert.ok(editHtml.includes('id="idCardHint" class="input-hint"'));
  assert.ok(editHtml.includes('id="phoneHint" class="input-hint"'));

  function buildEditDom(url, initialProfiles = []) {
    const env = createFakeDom({ url });
    const { FakeElement: EF, doc } = env;
    env.storageData.profiles = initialProfiles;

    const form = new EF('form', { id: 'profileForm' });
    const title = new EF('h1', { id: 'dialogTitle' });
    const branchFields = new EF('div', { id: 'branchFields' });
    const formError = new EF('p', { id: 'formError' });
    const cancelEdit = new EF('button', { id: 'cancelEdit' });
    const closeEditor = new EF('button', { id: 'closeEditor' });

    function addField(id, hintId, value = '') {
      const wrap = new EF('div', { className: 'input-wrap' });
      const input = new EF('input', { id, value });
      const hint = new EF('span', { id: hintId, className: 'input-hint', hidden: true });
      wrap.append(input, hint);
      form.append(wrap);
      return { wrap, input, hint };
    }

    const userName = addField('userName', 'userNameHint');
    const idCard = addField('idCard', 'idCardHint');
    const phone = addField('phone', 'phoneHint');
    const district = new EF('input', { id: 'district' });
    const appointmentQuantity = addField('appointmentQuantity', 'appointmentQuantityHint', '10');
    const appointmentDate = addField('appointmentDate', 'appointmentDateHint');

    form.append(district, branchFields, formError);
    doc.body.append(title, closeEditor, form, cancelEdit);

    env.loadScripts(extractHtmlScripts('edit.html'));
    doc.dispatchEvent(new env.win.Event('DOMContentLoaded'));
    return {
      env,
      form,
      fields: { userName, idCard, phone, district, appointmentQuantity, appointmentDate }
    };
  }

  // 1. 新增模式：输入错误格式立即在输入框内部提示红字，且点击保存仍成功写入并关闭窗口
  const existingValidId = '11010519491231002X';
  const addCtx = buildEditDom('chrome-extension://test/edit.html?mode=add', [
    { id: 'existing-1', userName: '已有用户', idCard: existingValidId, phone: '13800138000', appointmentQuantity: 10, branches: {} }
  ]);
  await new Promise(resolve => setTimeout(resolve, 20));

  const { env: addEnv, form: addForm, fields } = addCtx;
  fields.userName.input.dispatchEvent(new addEnv.win.Event('blur'));
  assert.equal(fields.userName.hint.textContent, '未填写');
  assert.equal(fields.userName.hint.hidden, false);
  assert.equal(fields.userName.wrap.classList.contains('has-hint'), true);

  fields.idCard.input.value = '123456';
  fields.idCard.input.dispatchEvent(new addEnv.win.Event('input'));
  assert.equal(fields.idCard.hint.textContent, '格式不正确');
  assert.equal(fields.idCard.hint.hidden, false);
  assert.equal(fields.idCard.wrap.classList.contains('has-hint'), true);

  // 输入与已有资料重复的有效身份证号 -> 提示身份证重复
  fields.idCard.input.value = existingValidId;
  fields.idCard.input.dispatchEvent(new addEnv.win.Event('input'));
  assert.equal(fields.idCard.hint.textContent, '身份证重复');
  assert.equal(fields.idCard.hint.hidden, false);

  // 改回非法格式测试不阻塞保存
  fields.idCard.input.value = '3206021990';
  fields.idCard.input.dispatchEvent(new addEnv.win.Event('input'));
  assert.equal(fields.idCard.hint.textContent, '格式不正确');

  fields.phone.input.value = '12345';
  fields.phone.input.dispatchEvent(new addEnv.win.Event('input'));
  assert.equal(fields.phone.hint.textContent, '格式不正确');
  assert.equal(fields.phone.hint.hidden, false);

  fields.appointmentQuantity.input.value = '20';
  fields.appointmentQuantity.input.dispatchEvent(new addEnv.win.Event('input'));
  assert.equal(fields.appointmentQuantity.hint.textContent, '需填 1-10');
  assert.equal(fields.appointmentQuantity.hint.hidden, false);

  fields.appointmentDate.input.value = '2027-02-01';
  fields.appointmentDate.input.dispatchEvent(new addEnv.win.Event('change'));
  assert.equal(fields.appointmentDate.hint.textContent, '超出日期范围');
  assert.equal(fields.appointmentDate.hint.hidden, false);

  // 校验未通过也允许保存
  addForm.dispatchEvent(new addEnv.win.Event('submit', { cancelable: true }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(addEnv.storageData.profiles.length, 2);
  const saved = addEnv.storageData.profiles[1];
  assert.equal(saved.idCard, '3206021990');
  assert.equal(saved.phone, '12345');
  assert.equal(saved.appointmentQuantity, 20);
  assert.equal(saved.appointmentDate, '2027-02-01');
  assert.equal(addEnv.getCloseCount(), 1);

  // 2. 编辑模式重新打开未通过校验的资料：立即展示各输入框内部红色提示，修正后清除提示
  const editCtx = buildEditDom(`chrome-extension://test/edit.html?mode=edit&id=${saved.id}`, addEnv.storageData.profiles);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(editCtx.fields.userName.hint.textContent, '未填写');
  assert.equal(editCtx.fields.idCard.hint.textContent, '格式不正确');
  assert.equal(editCtx.fields.phone.hint.textContent, '格式不正确');
  assert.equal(editCtx.fields.appointmentQuantity.hint.textContent, '需填 1-10');
  assert.equal(editCtx.fields.appointmentDate.hint.textContent, '超出日期范围');

  editCtx.fields.phone.input.value = '13900139000';
  editCtx.fields.phone.input.dispatchEvent(new editCtx.env.win.Event('input'));
  assert.equal(editCtx.fields.phone.hint.textContent, '');
  assert.equal(editCtx.fields.phone.hint.hidden, true);
  assert.equal(editCtx.fields.phone.wrap.classList.contains('has-hint'), false);
});

test('background.js 本机 OCR HTTP 桥接与侧边栏开关/在线状态展示', async () => {
  // 1. background.js: ocrHealth & ocrRecognize（在线与离线）
  const bgEnv = createFakeDom();
  const fetchCalls = [];
  bgEnv.setFetchHandler(async (url, init) => {
    fetchCalls.push({ url, method: init?.method, body: init?.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/status')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { success: true, data: { ocr_enabled: true, version: '0.1.0' } };
        }
      };
    }
    if (url.endsWith('/ocr')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { success: true, data: { text: 'A7K9' }, elapsed_ms: 5 };
        }
      };
    }
    throw new Error('unexpected url');
  });

  bgEnv.loadScripts(['background.js']);
  const healthOnline = await bgEnv.sendRuntimeMessage({ action: 'ocrHealth' });
  assert.equal(healthOnline.online, true);
  assert.equal(healthOnline.endpoint, 'http://127.0.0.1:9898');

  const ocrOk = await bgEnv.sendRuntimeMessage({
    action: 'ocrRecognize',
    image: 'data:image/png;base64,AA==',
    charsetRange: 6
  });
  assert.equal(ocrOk.success, true);
  assert.equal(ocrOk.text, 'A7K9');
  assert.equal(fetchCalls[1].body.charset_range, 6);

  bgEnv.setFetchHandler(async () => {
    throw new Error('ECONNREFUSED');
  });
  const healthOffline = await bgEnv.sendRuntimeMessage({ action: 'ocrHealth' });
  assert.equal(healthOffline.online, false);
  const ocrOffline = await bgEnv.sendRuntimeMessage({ action: 'ocrRecognize', image: 'data:image/png;base64,AA==' });
  assert.equal(ocrOffline.success, false);
  assert.equal(ocrOffline.offline, true);

  // 2. Side Panel: 自动识别开关 + 在线状态指示灯 + 刷新检测 + 下发 ocrSettings
  const popupHtml = readText('popup.html');
  assert.ok(popupHtml.includes('id="ocrAutoFill"'));
  assert.ok(popupHtml.includes('id="ocrStatusDot"'));
  assert.ok(popupHtml.includes('id="ocrStatusText"'));
  assert.ok(popupHtml.includes('id="refreshOcrStatus"'));

  const panelEnv = createFakeDom({ url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order-coins' });
  const { FakeElement: PF, doc: pDoc } = panelEnv;
  panelEnv.storageData.profiles = [{
    id: 'p1',
    userName: '张三',
    idCard: '320602199001011234',
    phone: '13800138000',
    appointmentQuantity: 10,
    branches: { bankcomm: '南通分行营业部' }
  }];
  let serviceOnline = true;
  panelEnv.setRuntimeSendHandler(msg => {
    if (msg.action === 'ocrHealth') {
      return serviceOnline
        ? { online: true, latencyMs: 4, endpoint: 'http://127.0.0.1:9898' }
        : { online: false, error: '未启动' };
    }
    return { success: false };
  });

  let sentFillMsg = null;
  panelEnv.chrome.tabs.sendMessage = (tabId, msg, cb) => {
    sentFillMsg = msg;
    cb({
      success: true,
      filled: ['姓名', '附加码'],
      missing: [],
      branchStatus: 'selected',
      dateStatus: 'selected',
      captchaStatus: 'filled',
      captchaText: 'A7K9',
      captchaLabel: '附加码',
      stepStatus: 'complete',
      reminder: '已自动识别附加码（A7K9）。'
    });
  };

  for (const id of [
    'addProfile', 'editProfile', 'deleteProfile', 'profileSelect',
    'profileSummary', 'activeBank', 'fillButton', 'status',
    'ocrStatusDot', 'ocrStatusText', 'refreshOcrStatus',
    'bankLinks', 'importData', 'exportData', 'importFile'
  ]) {
    pDoc.body.append(new PF('div', { id }));
  }
  const ocrToggle = new PF('input', { id: 'ocrAutoFill', type: 'checkbox' });
  ocrToggle.checked = true;
  pDoc.body.append(ocrToggle);

  panelEnv.loadScripts(extractHtmlScripts('popup.html'));
  pDoc.dispatchEvent(new panelEnv.win.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 30));

  assert.equal(ocrToggle.checked, true);
  assert.equal(pDoc.getElementById('ocrStatusDot').classList.contains('is-online'), true);
  assert.match(pDoc.getElementById('ocrStatusText').textContent, /本机服务在线/);

  // 切换开关为关闭并持久化
  ocrToggle.checked = false;
  ocrToggle.dispatchEvent(new panelEnv.win.Event('change'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(panelEnv.storageData.ocrAutoFill, false);

  // 点击一键填写，确认透传 ocrSettings.enabled = false
  pDoc.getElementById('fillButton').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(sentFillMsg.ocrSettings.enabled, false);

  // 服务变为离线并点刷新
  serviceOnline = false;
  pDoc.getElementById('refreshOcrStatus').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(pDoc.getElementById('ocrStatusDot').classList.contains('is-offline'), true);
  assert.equal(pDoc.getElementById('ocrStatusText').textContent, '本机服务未启动');
});

test('通用 OCR 与四家银行精准验证码识别：交行/邮储/工行/华夏分别调用并排除短信验证码', async () => {
  const manifest = JSON.parse(readText('manifest.json'));
  const sampleImgDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  // 1. 交通银行：识别“附加码”且不触碰“短信验证码”，支持开关关闭跳过
  {
    const entry = manifest.content_scripts.find(e => e.matches.some(m => m.includes('95559.com.cn')));
    const env = createFakeDom({
      url: 'https://apply.95559.com.cn/personbank/commemorativeOrderCoins/index.html#/order-coins'
    });
    const { FakeElement, doc } = env;
    const ocrRequests = [];
    env.setRuntimeSendHandler(msg => {
      if (msg.action === 'ocrRecognize') {
        ocrRequests.push(msg);
        return { success: true, text: 'K8M2', elapsedMs: 5 };
      }
      return { success: false };
    });

    function addSelect(placeholder, value) {
      const wrap = new FakeElement('div', { className: 'el-select' });
      const input = new FakeElement('input', { placeholder, value });
      wrap.append(input);
      doc.body.append(wrap);
      return input;
    }
    function addRow(labelText, ...children) {
      const item = new FakeElement('div', { className: 'el-form-item' });
      const label = new FakeElement('label', { className: 'el-form-item__label', textContent: labelText });
      const content = new FakeElement('div', { className: 'el-form-item__content' });
      content.append(...children);
      item.append(label, content);
      doc.body.append(item);
      return content;
    }

    addSelect('请选择省', '江苏省');
    addSelect('请选择市', '南通市');
    addSelect('请选择区', '崇川区');
    addSelect('请选择预约兑换的网点', '南通分行营业部');
    addRow('网点地址', new FakeElement('div', { textContent: '江苏省南通市崇川区人民中路78号' }));
    addRow('网点可预约数量', new FakeElement('div', { textContent: '100' }));

    addRow('客户姓名', new FakeElement('input', { placeholder: '请输入客户姓名', value: '王五' }));
    addRow('证件号码', new FakeElement('input', { placeholder: '请输入证件号码', value: '320602199001011234' }));
    addRow('手机号码', new FakeElement('input', { placeholder: '请输入手机号码', value: '13800138000' }));
    addRow('预约数量', new FakeElement('input', { placeholder: '请输入预约数量', value: '10' }));
    const dateEditor = new FakeElement('div', { className: 'el-date-editor' });
    dateEditor.append(new FakeElement('input', { placeholder: '请选择兑换日期', value: '2027-01-06' }));
    addRow('兑换日期', dateEditor);

    const captchaInput = new FakeElement('input', { placeholder: '请输入附加码' });
    const captchaImg = new FakeElement('img', { src: sampleImgDataUrl });
    addRow('附加码', captchaInput, captchaImg);

    const smsInput = new FakeElement('input', { placeholder: '请输入短信验证码' });
    addRow('短信验证码', smsInput);

    env.loadScripts(entry.js);
    const respOn = await env.sendRuntimeMessage({
      action: 'fillAppointment',
      bankKey: 'bankcomm',
      ocrSettings: { enabled: true },
      profile: {
        userName: '王五',
        idCard: '320602199001011234',
        phone: '13800138000',
        district: '崇川区',
        appointmentQuantity: 10,
        appointmentDate: '2027-01-06',
        branches: { bankcomm: '南通分行营业部' }
      }
    });

    assert.equal(respOn.success, true);
    assert.equal(respOn.captchaStatus, 'filled');
    assert.equal(respOn.captchaText, 'K8M2');
    assert.equal(captchaInput.value, 'K8M2');
    assert.equal(smsInput.value, '');
    assert.equal(ocrRequests.length, 1);
    assert.equal(ocrRequests[0].image, sampleImgDataUrl);
    assert.equal(ocrRequests[0].charsetRange, 6);

    // 开关关闭时跳过 OCR
    captchaInput.value = '';
    const respOff = await env.sendRuntimeMessage({
      action: 'fillAppointment',
      bankKey: 'bankcomm',
      ocrSettings: { enabled: false },
      profile: {
        userName: '王五',
        idCard: '320602199001011234',
        phone: '13800138000',
        district: '崇川区',
        appointmentQuantity: 10,
        appointmentDate: '2027-01-06',
        branches: { bankcomm: '南通分行营业部' }
      }
    });
    assert.equal(respOff.captchaStatus, 'disabled');
    assert.equal(captchaInput.value, '');
    assert.equal(ocrRequests.length, 1);
  }

  // 2. 邮储 / 工行 / 华夏：各自适配器调用通用 OCR 自动填入图形验证码且不触碰短信验证码
  const simpleBanks = [
    { key: 'psbc', url: 'https://pbank.psbc.com/perbank/commemorativeCoinMake.gate', hostPart: 'pbank.psbc.com', code: 'epk3Xu' },
    { key: 'icbc', url: 'https://jnb.icbc.com.cn/ICBCCOINWEBPC/#/order', hostPart: 'jnb.icbc.com.cn', code: '9G4H' },
    { key: 'hxb', url: 'https://jnb.hxb.com.cn/zjyw/p/index.html#/', hostPart: 'jnb.hxb.com.cn', code: '7T2Q' }
  ];

  for (const spec of simpleBanks) {
    const entry = manifest.content_scripts.find(e => e.matches.some(m => m.includes(spec.hostPart)));
    const env = createFakeDom({ url: spec.url });
    const { FakeElement, doc } = env;
    env.setRuntimeSendHandler(msg => {
      if (msg.action === 'ocrRecognize') {
        return { success: true, text: spec.code, elapsedMs: 6 };
      }
      return { success: false };
    });

    const addField = (labelText, el) => {
      const row = new FakeElement('div', { className: 'form-item' });
      row.append(new FakeElement('label', { textContent: labelText }), el);
      doc.body.append(row);
    };

    addField('客户姓名', new FakeElement('input', { id: spec.key === 'psbc' ? 'name' : 'custName', placeholder: '请输入姓名' }));
    addField('证件号码', new FakeElement('input', { id: spec.key === 'psbc' ? 'idNo' : 'paperNum', placeholder: '请输入身份证号' }));
    addField('手机号码', new FakeElement('input', { id: spec.key === 'psbc' ? 'phone' : 'mobileno', placeholder: '请输入手机号' }));

    const branchSel = new FakeElement('select', { id: spec.key === 'icbc' ? 'bankSite' : 'branchField' });
    branchSel.append(new FakeElement('option', { value: 'b1', textContent: '南通分行营业部' }));
    addField('兑换网点', branchSel);

    const qtySel = new FakeElement('select', { id: spec.key === 'psbc' ? 'num' : 'exchangeQuanlity' });
    qtySel.append(new FakeElement('option', { value: '10', textContent: '10枚' }));
    addField('预约数量', qtySel);

    const dateSel = new FakeElement('select', { id: spec.key === 'icbc' ? 'exchangeTime' : 'dateField' });
    dateSel.append(new FakeElement('option', { value: '2027-01-06', textContent: '2027-01-06' }));
    addField('兑换日期', dateSel);

    const captchaRow = new FakeElement('div', { className: 'form-item' });
    const captchaInput = new FakeElement('input', { id: 'picCode', placeholder: '请输入图形验证码' });
    const captchaImg = new FakeElement('img', { id: 'picCodeImg', src: sampleImgDataUrl });
    captchaRow.append(new FakeElement('label', { textContent: '图形验证码' }), captchaInput, captchaImg);
    doc.body.append(captchaRow);

    const smsInput = new FakeElement('input', { id: 'smsCode', placeholder: '请输入短信验证码' });
    addField('短信验证码', smsInput);

    env.loadScripts(entry.js);
    const resp = await env.sendRuntimeMessage({
      action: 'fillAppointment',
      bankKey: spec.key,
      ocrSettings: { enabled: true },
      profile: {
        userName: '李四',
        idCard: '320602199102021234',
        phone: '13900139000',
        district: '崇川区',
        appointmentQuantity: 10,
        appointmentDate: '2027-01-06',
        branches: { [spec.key]: '南通分行营业部' }
      }
    });

    assert.equal(resp.success, true, `${spec.key} 应成功回填`);
    assert.equal(resp.captchaStatus, 'filled', `${spec.key} 应自动识别图形验证码`);
    assert.equal(resp.captchaText, spec.code);
    assert.equal(captchaInput.value, spec.code);
    assert.equal(smsInput.value, '');
  }
});
