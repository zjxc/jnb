(function (JNB) {
  const FIELD_PATTERNS = {
    name: /客户姓名|姓名|真实姓名|\bname\b/i,
    idCard: /身份证号码|身份证号|证件号码|证件号|身份证|idcard|identno|id_no/i,
    phone: /手机号码|手机号|移动电话|联系电话|联系方式|mobile|mobileno|phone/i,
    branch: /兑换网点|预约网点|选择网点|营业网点|网点|预约支行|银行网点|banksite|branch/i,
    quantity: /预约数量|兑换数量|预约套数|数量|枚数|quantity|amount/i,
    date: /预约兑换日期|兑换日期|预约日期|兑换时间|预约时间|exchangetime|exchangedate|appointmentdate/i,
    province: /所在省份|选择省份|预约省份|省份|province/i,
    city: /所在城市|选择城市|所在市|地市|城市|city/i,
    district: /所在区县|选择区县|区县|县区|district|county/i
  };

  const FIELD_LABELS = {
    name: '姓名',
    idCard: '证件号',
    phone: '手机号',
    branch: '网点',
    quantity: '数量',
    date: '兑换日期',
    province: '省份',
    city: '城市',
    district: '区县'
  };

  const DEFAULT_MENU_SELECTORS = [
    '[role="listbox"]',
    '[role="menu"]',
    '.el-select-dropdown',
    '.el-autocomplete-suggestion',
    '.ant-select-dropdown',
    '.dropdown-menu'
  ];

  const DEFAULT_OPTION_SELECTORS = [
    '[role="option"]',
    '[role="menuitem"]',
    '.el-select-dropdown__item',
    '.ant-select-item-option',
    'li',
    'button'
  ];

  function fieldLabel(kind) {
    return FIELD_LABELS[kind] || kind;
  }

  function isVisible(element, strictVisibility = false) {
    if (!element) return false;
    const baseVisible = element.getClientRects().length > 0
      && getComputedStyle(element).visibility !== 'hidden';
    if (!baseVisible) return false;
    if (!strictVisibility) return true;
    return !element.checkVisibility
      || element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  function hasSelectedValue(control) {
    const value = String(control.value || control.textContent || '').trim();
    return Boolean(value) && !/请选择|未选择|^--+$/.test(value);
  }

  function isAutocompleteControl(control) {
    return control.matches('[role="combobox"], input[readonly], input[aria-haspopup="listbox"]')
      || control.getAttribute('aria-autocomplete') === 'list'
      || Boolean(control.getAttribute('aria-controls'))
      || Boolean(control.getAttribute('aria-owns'))
      || Boolean(control.closest('[role="combobox"], .el-autocomplete, .ant-select, .el-select'));
  }

  function isVerificationControl(text) {
    return /验证码|附加码|图形码|短信码|captcha|verification|verify.?code/i.test(text);
  }

  function nearbyLabelText(control) {
    const textParts = [];
    if (control.labels) {
      textParts.push(...[...control.labels].map(label => label.textContent || ''));
    }

    let parent = control.parentElement;
    for (let depth = 0; parent && depth < 4; depth += 1, parent = parent.parentElement) {
      if (parent.matches('label')) textParts.push(parent.textContent || '');
      if (parent.matches('.el-form-item, .form-item, .form-group, .form-row, tr, [role="group"]')) {
        textParts.push(parent.textContent || '');
        break;
      }
    }
    return textParts.join(' ');
  }

  function setControlValue(control, value, dispatchChange) {
    if (control.isContentEditable) {
      control.textContent = value;
    } else {
      const prototype = Object.getPrototypeOf(control);
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
      if (descriptor?.set) {
        descriptor.set.call(control, value);
      } else {
        control.value = value;
      }
    }

    control.dispatchEvent(new Event('input', { bubbles: true }));
    if (dispatchChange) {
      control.dispatchEvent(new Event('change', { bubbles: true }));
      control.dispatchEvent(new Event('blur', { bubbles: true }));
    }
  }

  function normalizeOptionText(value, isQuantity) {
    let text = String(value || '').replace(/\s+/g, '').toLowerCase();
    if (isQuantity) text = text.replace(/枚|套/g, '');
    const date = text.match(/(20\d{2})\D{0,3}(0?[1-9]|1[0-2])\D{0,3}(0?[1-9]|[12]\d|3[01])/);
    if (date) return `${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`;
    const monthDay = text.match(/(0?[1-9]|1[0-2])月(0?[1-9]|[12]\d|3[01])日?/);
    if (monthDay) return `${monthDay[1].padStart(2, '0')}-${monthDay[2].padStart(2, '0')}`;
    return text;
  }

  function isRegionTarget(value) {
    return /省|市|区|县/.test(String(value || ''));
  }

  function findSelectOption(select, target, allowQuantity, allowBranchPartial = false) {
    const options = [...select.options].filter(option => option.value !== '');
    const normalizedTarget = normalizeOptionText(target, allowQuantity);
    const exact = options.find(option => normalizeOptionText(option.textContent, allowQuantity) === normalizedTarget
      || normalizeOptionText(option.value, allowQuantity) === normalizedTarget);
    if (exact) return exact;

    const matching = options.filter(option => {
      const text = normalizeOptionText(option.textContent, allowQuantity);
      const value = normalizeOptionText(option.value, allowQuantity);
      if (!text && !value) return false;
      return text.includes(normalizedTarget) || normalizedTarget.includes(text)
        || value.includes(normalizedTarget) || normalizedTarget.includes(value);
    });

    if (matching.length === 1 && (allowBranchPartial || allowQuantity || isRegionTarget(target))) {
      return matching[0];
    }
    return null;
  }

  function selectNativeOption(select, option) {
    select.value = option.value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function waitForCondition(readValue, timeoutMs, isActive) {
    const active = typeof isActive === 'function' ? isActive : () => true;
    return new Promise(resolve => {
      const initial = readValue();
      if (initial || !active()) {
        resolve(initial || null);
        return;
      }

      const observer = new MutationObserver(check);
      const timeout = setTimeout(() => finish(null), timeoutMs);
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      check();

      function check() {
        if (!active()) {
          finish(null);
          return;
        }
        const value = readValue();
        if (value) finish(value);
      }

      function finish(value) {
        observer.disconnect();
        clearTimeout(timeout);
        resolve(value);
      }
    });
  }

  function waitForSelectOption(select, target, timeoutMs, isActive, allowBranchPartial = false, allowQuantity = false) {
    return waitForCondition(
      () => findSelectOption(select, target, allowQuantity, allowBranchPartial),
      timeoutMs,
      isActive
    );
  }

  function getVisibleOptionElements(control, options = {}) {
    const controlledIds = control
      ? [control.getAttribute('aria-controls'), control.getAttribute('aria-owns')].filter(Boolean)
      : [];
    const controlledElements = controlledIds.map(id => document.getElementById(id)).filter(Boolean);
    const menuSelector = [...DEFAULT_MENU_SELECTORS, ...(options.extraMenuSelectors || [])].join(', ');
    const optionSelector = [...DEFAULT_OPTION_SELECTORS, ...(options.extraOptionSelectors || [])].join(', ');
    const menuRoots = controlledElements.length > 0
      ? controlledElements
      : [...document.querySelectorAll(menuSelector)].filter(el => isVisible(el));

    const candidates = menuRoots.flatMap(root => [...root.querySelectorAll(optionSelector)]);
    return [...new Set(candidates)].filter(candidate =>
      isVisible(candidate) && !candidate.matches('input, textarea, select')
    );
  }

  function findVisibleOption(target, kind, control, options = {}) {
    const visibleCandidates = getVisibleOptionElements(control, options);
    const isQuantity = kind === 'quantity';
    const exactText = normalizeOptionText(target, isQuantity);
    const exact = visibleCandidates.find(
      candidate => normalizeOptionText(candidate.textContent, isQuantity) === exactText
    );
    if (exact) return exact;

    const matches = visibleCandidates.filter(candidate => {
      const text = normalizeOptionText(candidate.textContent, isQuantity);
      return text && (text.includes(exactText) || exactText.includes(text));
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function waitForVisibleOption(target, timeoutMs, isActive, kind, control = null, options = {}) {
    return waitForCondition(() => findVisibleOption(target, kind, control, options), timeoutMs, isActive);
  }

  function findField(bank, kind, options = {}) {
    const {
      includeDisabled = false,
      strictVisibility = false,
      getLabelText = null,
      shouldSkipLabelCandidate = null
    } = options;

    const usable = control => (includeDisabled || !control.disabled)
      && control.type !== 'hidden'
      && control.getAttribute('aria-hidden') !== 'true'
      && (!strictVisibility || isVisible(control, true));

    const selectors = bank?.selectors?.[kind] || [];
    for (const selector of selectors) {
      const control = [...document.querySelectorAll(selector)].find(usable);
      if (control) return control;
    }

    const pattern = FIELD_PATTERNS[kind];
    if (!pattern) return null;

    const candidates = [...document.querySelectorAll(
      'input:not([type="hidden"]):not([type="button"]):not([type="submit"]), select, textarea, [role="combobox"]'
    )];

    return candidates.find(control => {
      if (!usable(control)) return false;
      if (kind === 'date' && control.matches('input[type="date"]')) return true;

      const attributes = [
        control.id,
        control.name,
        control.getAttribute('placeholder'),
        control.getAttribute('aria-label'),
        control.getAttribute('title')
      ].filter(Boolean).join(' ');

      if (isVerificationControl(attributes)) return false;
      if (pattern.test(attributes)) return true;

      const labelText = typeof getLabelText === 'function'
        ? getLabelText(control)
        : nearbyLabelText(control);
      if (typeof shouldSkipLabelCandidate === 'function'
        && shouldSkipLabelCandidate({ control, kind, attributes, labelText })) {
        return false;
      }
      return !isVerificationControl(labelText) && pattern.test(labelText);
    }) || null;
  }

  function showPageStatus(bankLabel, message, type) {
    let status = document.getElementById('jnb27-page-status');
    if (!status) {
      status = document.createElement('div');
      status.id = 'jnb27-page-status';
      status.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:2147483647',
        'max-width:360px',
        'padding:10px 14px',
        'border:1px solid #d0d5dd',
        'border-radius:9px',
        'box-shadow:0 4px 18px rgba(16,24,40,.18)',
        'background:#fff',
        'color:#1d2939',
        'font:13px/1.5 system-ui,sans-serif'
      ].join(';');
      document.documentElement.append(status);
    }

    status.textContent = `${bankLabel} · ${message}`;
    status.style.borderColor = type === 'warning' ? '#f79009' : type === 'ready' ? '#12b76a' : '#84adff';
    status.style.borderLeftWidth = '4px';
    status.style.borderLeftStyle = 'solid';
    clearTimeout(status.dismissTimer);
    status.dismissTimer = setTimeout(() => status.remove(), type === 'pending' ? 12000 : 7000);
  }

  JNB.dom = {
    FIELD_PATTERNS,
    fieldLabel,
    isVisible,
    hasSelectedValue,
    isAutocompleteControl,
    isVerificationControl,
    nearbyLabelText,
    setControlValue,
    normalizeOptionText,
    isRegionTarget,
    findSelectOption,
    selectNativeOption,
    waitForCondition,
    waitForSelectOption,
    getVisibleOptionElements,
    findVisibleOption,
    waitForVisibleOption,
    findField,
    showPageStatus
  };
})(globalThis.JNB = globalThis.JNB || {});
