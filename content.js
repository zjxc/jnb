const BANKS = {
  icbc: {
    label: '工商银行',
    hosts: ['jnb.icbc.com.cn', 'static.jnb.icbc.com.cn'],
    selectors: {
      name: ['#custName'],
      idCard: ['#paperNum'],
      phone: ['#mobileno'],
      branch: ['#bankSite'],
      quantity: ['#exchangeQuanlity'],
      date: ['#exchangeTime']
    }
  },
  bankcomm: {
    label: '交通银行',
    hosts: ['apply.95559.com.cn'],
    selectors: {
      name: ['.rarewords-input input[role="textbox"]'],
      province: [
        'input[placeholder*="请选择分行"]',
        'input[placeholder*="分行"]'
      ],
      branch: [
        'input[placeholder*="请选择预约兑换的网点"]',
        'input[placeholder*="预约兑换的网点"]',
        'input[placeholder*="网点"]',
        'input[placeholder*="支行"]'
      ],
      quantity: [
        'input[placeholder*="预约数量"]',
        'input[name*="quantity" i]',
        'input[id*="quantity" i]'
      ],
      date: [
        'input[placeholder*="兑换日期"]',
        'input[type="date"]'
      ]
    }
  },
  psbc: {
    label: '邮储银行',
    hosts: ['pbank.psbc.com'],
    selectors: {
      name: ['#name'],
      idCard: ['#idNo'],
      phone: ['#phone'],
      province: ['.e-select-province'],
      city: ['.e-select-city'],
      district: ['.e-select-country'],
      branch: ['#branchSelect .e-select-branch'],
      quantity: ['#num'],
      date: ['#edateSelect .e-select-edate']
    }
  },
  hxb: {
    label: '华夏银行',
    hosts: ['jnb.hxb.com.cn', 'mcm.hxb.com.cn'],
    selectors: {}
  }
};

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

const bankKey = Object.keys(BANKS).find(key => BANKS[key].hosts.includes(window.location.hostname));
let selectionRun = 0;

if (bankKey) {
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action !== 'fillAppointment') return false;

    if (request.bankKey !== bankKey) {
      sendResponse({ success: false, message: '当前页面银行和选择的银行不匹配。' });
      return false;
    }

    if (!request.profile) {
      sendResponse({ success: false, message: '没有收到预约资料。' });
      return false;
    }

    fillAppointment(request.profile)
      .then(sendResponse)
      .catch(() => sendResponse({ success: false, message: '回填过程中发生错误，请检查银行页面后重试。' }));
    return true;
  });
}

async function fillAppointment(profile) {
  const runId = ++selectionRun;
  if (bankKey === 'bankcomm' && !isBankcommOrderPage()) {
    return { success: false, message: '请进入交行纪念币预约表单后再填写。' };
  }
  if (bankKey === 'bankcomm' && /^#\/order-coins(?:[/?]|$)/.test(window.location.hash)
    && document.querySelector('.el-select input[placeholder="请选择省"]')) {
    return fillBankcommForm(profile, runId);
  }
  const branchControl = findField('branch', bankKey === 'bankcomm');
  const quantityControl = findField('quantity');
  const dateControl = findField('date');
  const personalFields = ['name', 'idCard', 'phone'].map(kind => findField(kind));
  const isBankcommPersonalStep = bankKey === 'bankcomm'
    && !branchControl
    && personalFields.every(Boolean);
  const isAppointmentForm = (branchControl && quantityControl && dateControl)
    || isBankcommPersonalStep;

  if (!isAppointmentForm) {
    return {
      success: false,
      message: '当前页没有可回填的预约表单，请进入预约填写步骤后重试。'
    };
  }

  const filled = [];
  const missing = [];
  const personalValues = {
    name: profile.userName,
    idCard: profile.idCard,
    phone: profile.phone
  };

  const branchName = String(profile.branches?.[bankKey] || '').trim();
  showPageStatus('正在填写资料并匹配预约网点…', 'pending');

  const result = await resolveRegionAndBranch({
    profile,
    personalValues,
    branchName,
    branchControl,
    quantityControl,
    dateControl,
    isBankcommPersonalStep,
    filled,
    missing,
    runId
  });
  if (!isCurrentRun(runId)) return { success: false, message: '已开始新一轮填写。' };
  let stepStatus = 'complete';

  if (bankKey === 'bankcomm' && branchControl && personalFields.every(control => !control)) {
    stepStatus = result?.branchStatus === 'selected' && missing.length === 0 && isCurrentRun(runId)
      ? await continueBankcommOrder(profile, filled, missing, runId) : 'needs-review';
  }

  return {
    success: true,
    bankName: BANKS[bankKey].label,
    filled,
    missing,
    ...result,
    stepStatus,
    reminder: '验证码、短信验证和服务须知确认请手动完成，检查后再提交。'
  };
}

function isBankcommOrderPage() {
  return window.location.pathname === '/personbank/commemorativeOrderCoins/index.html'
    && /^#\/order(?:-coins)?(?:[/?]|$)/.test(window.location.hash);
}

async function continueBankcommOrder(profile, filled, missing, runId) {
  const nextButton = findVisibleStepButton();
  if (!nextButton) return 'next-step';

  nextButton.click();
  const personalFields = await waitForCondition(() => {
    const controls = ['name', 'idCard', 'phone'].map(kind => findField(kind));
    return controls.every(Boolean) ? controls : null;
  }, 7000, runId);
  if (!personalFields || !isCurrentRun(runId)) return 'next-step';

  const personalValues = {
    name: profile.userName,
    idCard: profile.idCard,
    phone: profile.phone
  };
  for (const [kind, value] of Object.entries(personalValues)) {
    fillImmediateField(kind, value, filled, missing);
  }
  return 'personal-info';
}

function findVisibleStepButton() {
  const candidates = [...document.querySelectorAll(
    'button, [role="button"], input[type="button"], input[type="submit"]'
  )].filter(isVisible);
  return candidates.find(control => {
    const label = String(control.textContent || control.value || control.getAttribute('aria-label') || '')
      .replace(/\s+/g, '')
      .trim();
    return /^(下一步|下一页|继续)$/.test(label);
  }) || null;
}

function fillImmediateField(kind, value, filled, missing) {
  const control = findField(kind);
  if (!control) return;
  if (!value) {
    missing.push(fieldLabel(kind));
    return;
  }

  if (control.tagName === 'SELECT') {
    const option = findSelectOption(control, value, kind === 'quantity');
    if (!option) {
      missing.push(fieldLabel(kind));
      return;
    }
    selectNativeOption(control, option);
    filled.push(fieldLabel(kind));
    return;
  }

  if (control.readOnly) {
    missing.push(fieldLabel(kind));
    return;
  }

  setControlValue(control, value, true);
  filled.push(fieldLabel(kind));
}

async function resolveRegionAndBranch({
  profile,
  personalValues,
  branchName,
  branchControl,
  quantityControl,
  dateControl,
  isBankcommPersonalStep,
  filled,
  missing,
  runId
}) {
  try {
    const configuredBranch = BRANCH_CATALOG?.[bankKey]?.branches?.find(branch => branch.name === branchName);
    const region = {
      province: '江苏省',
      city: '南通市',
      district: String(configuredBranch?.district || profile.district || '').trim()
    };

    const regionFields = bankKey === 'bankcomm' ? [] : ['province', 'city', 'district'];
    for (const kind of regionFields) {
      if (!isCurrentRun(runId)) return;
      if (kind === 'district' && !region.district) continue;

      const control = findField(kind);
      if (!control) continue;
      await chooseControlValue(control, region[kind], kind, runId);
    }

    if (!isCurrentRun(runId)) return;

    for (const [kind, value] of Object.entries(personalValues)) {
      fillImmediateField(kind, value, filled, missing);
    }

    let branchStatus = 'missing';
    if (branchControl && branchName) {
      const currentBranchControl = bankKey === 'bankcomm' ? findField('branch') : await waitForCondition(
        () => findField('branch'), 9000, runId
      ) || branchControl;
      const branchResult = bankKey === 'bankcomm'
        ? await selectBankcommBranch(currentBranchControl, configuredBranch, branchName, runId)
        : await chooseBranch(currentBranchControl, branchName, runId);
      branchStatus = branchResult;
      if (branchResult === 'selected' || branchResult === 'typed') {
        filled.push(fieldLabel('branch'));
      } else {
        missing.push(fieldLabel('branch'));
      }
    } else if (!branchControl && isBankcommPersonalStep) {
      branchStatus = 'step-complete';
    } else if (!branchName) {
      branchStatus = 'unset';
      missing.push(fieldLabel('branch'));
    } else {
      missing.push(fieldLabel('branch'));
    }

    if (!isCurrentRun(runId)) return;

    let dateStatus = 'not-required';
    if (dateControl) {
      const currentDateControl = await waitForCondition(
        () => findField('date'),
        9000,
        runId
      ) || dateControl;
      if (!profile.appointmentDate) {
        if (currentDateControl && hasSelectedValue(currentDateControl)) {
          dateStatus = 'selected';
        } else {
          dateStatus = 'unset';
          missing.push(fieldLabel('date'));
        }
      } else {
        const dateSelected = Boolean(currentDateControl)
          && await chooseControlValue(currentDateControl, profile.appointmentDate, 'date', runId);
        dateStatus = dateSelected ? 'selected' : 'missing';
        if (dateSelected) filled.push(fieldLabel('date'));
        else missing.push(fieldLabel('date'));
      }
    }

    if (!quantityControl) {
      if (branchControl || dateControl) missing.push(fieldLabel('quantity'));
    } else {
      const currentQuantityControl = await waitForCondition(
        () => findField('quantity'),
        9000,
        runId
      ) || quantityControl;
      const quantityTarget = String(profile.appointmentQuantity || '');
      let quantitySelected = Boolean(currentQuantityControl)
        && await chooseControlValue(currentQuantityControl, quantityTarget, 'quantity', runId);
      if (!quantitySelected && currentQuantityControl
        && (currentQuantityControl.tagName === 'INPUT' || currentQuantityControl.tagName === 'TEXTAREA')
        && !isAutocompleteControl(currentQuantityControl)
        && !currentQuantityControl.readOnly) {
        setControlValue(currentQuantityControl, quantityTarget, true);
        quantitySelected = true;
      }
      if (quantitySelected) filled.push(fieldLabel('quantity'));
      else missing.push(fieldLabel('quantity'));
    }

    if (!isCurrentRun(runId)) return;

    if (bankKey === 'bankcomm' && branchControl) {
      const catalog = BRANCH_CATALOG.bankcomm;
      const expected = { province: catalog.province, city: catalog.city, district: region.district };
      for (const [kind, target] of Object.entries(expected)) {
        const control = findField(kind);
        if (!control || !(control.required || control.getAttribute('aria-required') === 'true'
          || control.closest('.el-form-item.is-required'))) continue;
        const value = String(control.selectedOptions?.[0]?.textContent || control.value || '').trim();
        const isDivision = kind === 'province' && control.placeholder?.includes('分行');
        if (!value || /请选择/.test(value) || (target && value !== target
          && !(isDivision && value === catalog.division))) missing.push(isDivision ? '分行' : fieldLabel(kind));
      }
    }
    const complete = missing.length === 0 && branchStatus !== 'typed';
    const branchMessage = branchStatus === 'selected'
      ? `已匹配网点“${branchName}”。`
      : branchStatus === 'typed'
        ? `已输入网点“${branchName}”，请确认页面候选项。`
        : branchStatus === 'step-complete'
          ? '网点步骤已完成。'
          : '网点需要手动确认。';
    const statusMessage = `${branchMessage}验证码、服务须知确认和最终提交请手动完成。`;
    showPageStatus(statusMessage, complete ? 'ready' : 'warning');
    return { branchStatus, dateStatus };
  } catch (error) {
    if (isCurrentRun(runId)) {
      showPageStatus('个人资料已填，网点查询未完成，请在页面手动选择。', 'warning');
    }
    throw error;
  }
}

async function chooseControlValue(control, target, kind, runId) {
  if (!target || !isCurrentRun(runId)) return false;

  if (bankKey === 'bankcomm' && kind === 'date' && control.tagName === 'INPUT') {
    if (control.closest('.el-date-editor')) {
      return setBankcommPickerDate(control, target,
        (read, timeout) => waitForCondition(read, timeout, runId));
    }
    if (control.value === target) return true;
    if (!control.readOnly && control.type === 'date') {
      setControlValue(control, target, true);
      await Promise.resolve();
      return findField('date')?.value === target;
    }
  }

  if (isCustomSelectControl(control)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      control.click();
      const option = await waitForVisibleOption(target, 7000, runId, kind, control);
      if (option && isCurrentRun(runId)) {
        option.click();
        return true;
      }
    }
    return false;
  }

  if (control.tagName === 'SELECT') {
    const allowQuantity = kind === 'quantity';
    let option = findSelectOption(control, target, allowQuantity);
    if (!option) {
      option = await waitForSelectOption(control, target, 5000, runId, false, allowQuantity);
    }
    if (!option || !isCurrentRun(runId)) return false;

    if (control.value !== option.value) {
      selectNativeOption(control, option);
    }
    return true;
  }

  if (isAutocompleteControl(control)) {
    if ((control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') && !control.readOnly) {
      setControlValue(control, target, false);
    }
    control.click();
    const option = await waitForVisibleOption(target, 4000, runId, kind);
    if (option && isCurrentRun(runId)) {
      option.click();
      return true;
    }
    return false;
  }

  if (control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') {
    if (control.readOnly) return false;
    setControlValue(control, target, true);
    return true;
  }

  return false;
}

async function selectBankcommBranch(control, branch, branchName, runId) {
  const target = branch?.name || branchName;
  if (!control || !isCurrentRun(runId)) return 'missing';
  if (control.tagName === 'SELECT') {
    const matches = [...control.options].filter(option =>
      option.textContent.trim() === target && option.value && !option.disabled
      && !option.closest('optgroup[disabled]')
    );
    if (matches.length !== 1) return 'missing';
    if (control.selectedOptions[0] !== matches[0]) selectNativeOption(control, matches[0]);
    await Promise.resolve();
    return findField('branch')?.selectedOptions?.[0]?.textContent.trim() === target
      ? 'selected' : 'missing';
  }

  const ids = ['aria-controls', 'aria-owns'].flatMap(attr =>
    (control.getAttribute(attr) || '').split(/\s+/).filter(Boolean)
  );
  const roots = ids.map(id => document.getElementById(id)).filter(Boolean);
  const wrapper = control.closest('.el-select, .el-autocomplete, [role="combobox"]');
  if (wrapper) roots.push(wrapper);
  const options = new Set(roots.flatMap(root => [...root.querySelectorAll(
    '[role="option"], .el-select-dropdown__item, .el-autocomplete-suggestion li'
  )]));
  const matches = [...options].filter(option => option.textContent.trim() === target
    && !option.matches('[aria-disabled="true"], [disabled], .is-disabled, .disabled'));
  const selected = () => matches.some(option => option.isConnected
    && option.matches('[aria-selected="true"], .selected, .is-selected'));
  const previousValue = control.value?.trim();
  const clicked = matches.length === 1 && !selected();
  if (clicked) {
    matches[0].click();
    await Promise.resolve();
  }
  const current = findField('branch');
  if (!current || !isCurrentRun(runId)) return 'missing';
  const addressMatches = branch?.address && [...document.querySelectorAll('.el-form-item, .form-row, tr')]
    .some(row => isVisible(row) && /网点地址|预约地址/.test(row.innerText)
      && row.innerText.includes(branch.address));
  if (current.value?.trim() === target && (selected() || addressMatches
    || (clicked && previousValue !== target))) return 'selected';
  if (current.tagName === 'INPUT' && !current.readOnly && !isAutocompleteControl(current)
      && !current.list && !wrapper) {
    if (current.value !== target) setControlValue(current, target, true);
    return current.value === target ? 'typed' : 'missing';
  }
  return 'missing';
}

async function chooseBranch(control, branchName, runId) {
  if (isCustomSelectControl(control)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      control.click();
      const option = await waitForVisibleOption(branchName, 7000, runId, 'branch', control);
      if (option && isCurrentRun(runId)) {
        option.click();
        return 'selected';
      }
    }
    return 'missing';
  }

  if (control.tagName === 'SELECT') {
    let option = findSelectOption(control, branchName, false, true);
    if (!option) option = await waitForSelectOption(control, branchName, 9000, runId, true);
    if (!option || !isCurrentRun(runId)) return 'missing';

    selectNativeOption(control, option);
    return 'selected';
  }

  if (isAutocompleteControl(control)) {
    if ((control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') && !control.readOnly) {
      setControlValue(control, branchName, false);
    }
    control.click();
    const option = await waitForVisibleOption(branchName, 9000, runId, 'branch');
    if (!option || !isCurrentRun(runId)) return 'missing';

    option.click();
    return 'selected';
  }

  if (control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') {
    const isAutocomplete = isAutocompleteControl(control);

    setControlValue(control, branchName, !isAutocomplete);
    if (isAutocomplete) control.click();
    if (!isAutocomplete) return 'typed';

    const option = await waitForVisibleOption(branchName, 9000, runId, 'branch', control);
    if (!option || !isCurrentRun(runId)) return 'missing';

    option.click();
    return 'selected';
  }

  return 'missing';
}

function findField(kind, includeDisabled = false) {
  const usable = control => (includeDisabled || !control.disabled)
    && control.type !== 'hidden' && control.getAttribute('aria-hidden') !== 'true'
    && (bankKey !== 'bankcomm' || (isVisible(control)
      && (!control.checkVisibility || control.checkVisibility({ opacityProperty: true, visibilityProperty: true }))));
  const selectors = BANKS[bankKey].selectors[kind] || [];
  for (const selector of selectors) {
    const control = [...document.querySelectorAll(selector)].find(usable);
    if (control) return control;
  }

  const pattern = FIELD_PATTERNS[kind];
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

    const labelText = bankKey === 'bankcomm'
      ? (control.closest('.el-form-item')?.querySelector('label')?.textContent || nearbyLabelText(control)).replace(/\s/g, '')
      : nearbyLabelText(control);
    if (bankKey === 'bankcomm' && kind === 'idCard' && /证件类型/.test(labelText)) return false;
    if (bankKey === 'bankcomm' && kind === 'branch' && /分行|省市区/.test(attributes)) return false;
    return !isVerificationControl(labelText) && pattern.test(labelText);
  }) || null;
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

function isCustomSelectControl(control) {
  return control.matches(
    '.e-select-province, .e-select-city, .e-select-country, .e-select-branch, .e-select-edate'
  ) || Boolean(control.closest('.e-select-show'));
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

function waitForSelectOption(select, target, timeoutMs, runId, allowBranchPartial = false, allowQuantity = false) {
  return waitForCondition(
    () => findSelectOption(select, target, allowQuantity, allowBranchPartial),
    timeoutMs,
    runId
  );
}

function waitForVisibleOption(target, timeoutMs, runId, kind, control = null) {
  return waitForCondition(() => findVisibleOption(target, kind, control), timeoutMs, runId);
}

function waitForCondition(readValue, timeoutMs, runId) {
  return new Promise(resolve => {
    const initial = readValue();
    if (initial || !isCurrentRun(runId)) {
      resolve(initial || null);
      return;
    }

    const observer = new MutationObserver(check);
    const timeout = setTimeout(() => finish(null), timeoutMs);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    check();

    function check() {
      if (!isCurrentRun(runId)) {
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

function findVisibleOption(target, kind, control) {
  const visibleCandidates = getVisibleOptionElements(control);
  const isQuantity = kind === 'quantity';
  const exactText = normalizeOptionText(target, isQuantity);
  const exact = visibleCandidates.find(candidate => normalizeOptionText(candidate.textContent, isQuantity) === exactText);
  if (exact) return exact;

  const matches = visibleCandidates.filter(candidate => {
    const text = normalizeOptionText(candidate.textContent, isQuantity);
    return text && (text.includes(exactText) || exactText.includes(text));
  });
  return matches.length === 1 ? matches[0] : null;
}

function getVisibleOptionElements(control) {
  const controlledIds = control
    ? [control.getAttribute('aria-controls'), control.getAttribute('aria-owns')].filter(Boolean)
    : [];
  const controlledElements = controlledIds.map(id => document.getElementById(id)).filter(Boolean);
  const menuRoots = controlledElements.length > 0
    ? controlledElements
    : [...document.querySelectorAll(
      '[role="listbox"], [role="menu"], .el-select-dropdown, .el-autocomplete-suggestion, .ant-select-dropdown, .dropdown-menu, .e-select-list'
    )].filter(isVisible);

  const candidates = menuRoots.flatMap(root => [...root.querySelectorAll(
    '[role="option"], [role="menuitem"], .el-select-dropdown__item, .ant-select-item-option, .e-select-list-item, li, button'
  )]);
  return [...new Set(candidates)].filter(candidate =>
    isVisible(candidate) && !candidate.matches('input, textarea, select')
  );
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

function isVisible(element) {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
}

function isCurrentRun(runId) {
  return selectionRun === runId;
}

function fieldLabel(kind) {
  return {
    name: '姓名',
    idCard: '证件号',
    phone: '手机号',
    branch: '网点',
    quantity: '数量',
    date: '兑换日期',
    province: '省份',
    city: '城市',
    district: '区县'
  }[kind] || kind;
}

function showPageStatus(message, type) {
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

  status.textContent = `${BANKS[bankKey].label} · ${message}`;
  status.style.borderColor = type === 'warning' ? '#f79009' : type === 'ready' ? '#12b76a' : '#84adff';
  status.style.borderLeftWidth = '4px';
  status.style.borderLeftStyle = 'solid';
  clearTimeout(status.dismissTimer);
  status.dismissTimer = setTimeout(() => status.remove(), type === 'pending' ? 12000 : 7000);
}
