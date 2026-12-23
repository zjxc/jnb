function bankcommDateText(value) {
  const parts = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(String(value ?? '').replace(/\s/g, ''));
  return parts ? [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-') : '';
}

async function setBankcommPickerDate(input, target, waitFor) {
  const iso = bankcommDateText(target);
  if (!iso || input.disabled) return false;
  if (input.readOnly) return selectBankcommCalendarDate(input, iso, waitFor);

  const run = selectionRun;
  const url = window.location.href;
  const stillEditing = () => isCurrentRun(run) && window.location.href === url
    && input.isConnected && document.activeElement === input;
  const panelOpen = () => [...document.querySelectorAll('.el-date-picker')].some(isVisible);
  function press(key, keyCode) {
    // Element UI 使用 keyCode。取消浏览器默认动作，回车只用于确认日期。
    const event = new KeyboardEvent('keydown', { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true });
    event.preventDefault();
    const editor = input.closest('.el-date-editor');
    const stopAtEditor = e => e.stopPropagation();
    editor.addEventListener('keydown', stopAtEditor);
    try {
      input.dispatchEvent(event);
    } finally {
      editor.removeEventListener('keydown', stopAtEditor);
    }
  }

  if (document.activeElement === input && !panelOpen()) input.blur();
  input.focus({ preventScroll: true });
  await new Promise(resolve => setTimeout(resolve, 0));
  if (!stillEditing()) return false;
  setControlValue(input, iso, false);
  input.dispatchEvent(new Event('change', { bubbles: true }));
  // 等本轮输入同步到表单，再回车结束编辑，官网才能收到带新日期的变更通知。
  await new Promise(resolve => setTimeout(resolve, 0));
  if (!stillEditing()) return false;
  press('Enter', 13);
  await Promise.resolve();

  const accepted = await waitFor(() => {
    const current = findField('date');
    return current && document.activeElement !== current && !panelOpen() && bankcommDateText(current.value) === iso;
  }, 1200);
  if (!accepted && stillEditing() && panelOpen()) press('Escape', 27);
  return Boolean(accepted);
}

async function selectBankcommCalendarDate(input, target, waitFor) {
  const iso = bankcommDateText(target);
  if (!iso || input.disabled) return false;
  const [year, month, day] = iso.split('-').map(Number);
  const desiredMonth = year * 12 + month - 1;
  const panels = () => [...document.querySelectorAll('.el-date-picker')].filter(isVisible);
  const readPanel = () => {
    const visible = panels();
    if (visible.length !== 1) return null;
    const panel = visible[0];
    const header = panel.querySelector('.el-date-picker__header')?.textContent.replace(/\s/g, '');
    const parts = /^(\d{4})年(\d{1,2})月$/.exec(header || '');
    return parts ? { panel, monthIndex: Number(parts[1]) * 12 + Number(parts[2]) - 1 } : null;
  };

  if (!panels().length) {
    input.focus();
    // Element UI 通常在 focus 时打开。某些版本绑定 click，或输入框本来就有焦点。
    await Promise.resolve();
    if (!panels().length) input.click();
  }
  let state = await waitFor(readPanel, 1500);
  for (let moves = 0; state && state.monthIndex !== desiredMonth && moves < 12; moves++) {
    const delta = desiredMonth - state.monthIndex;
    const step = Math.abs(delta) >= 12 ? 12 : 1;
    const label = step === 12 ? (delta > 0 ? '后一年' : '前一年') : (delta > 0 ? '下个月' : '上个月');
    const button = state.panel.querySelector(`button[aria-label="${label}"]`);
    if (!button || button.disabled) return false;
    const expected = state.monthIndex + Math.sign(delta) * step;
    button.click();
    state = await waitFor(() => {
      const current = readPanel();
      return current?.monthIndex === expected ? current : null;
    }, 1200);
  }
  if (state?.monthIndex !== desiredMonth) return false;
  const days = [...state.panel.querySelectorAll('.el-date-table td.available')].filter(cell =>
    !cell.matches('.prev-month, .next-month, .disabled, [aria-disabled="true"]')
    && isVisible(cell) && cell.textContent.trim() === String(day));
  if (days.length !== 1) return false;
  (days[0].querySelector('span') || days[0]).click();
  return Boolean(await waitFor(() => !panels().length && bankcommDateText(findField('date')?.value) === iso, 2000));
}

function bankcommVerificationVisible() {
  const rows = [...document.querySelectorAll('.el-form-item__label')];
  return ['附加码', '短信验证码'].every(text => rows.some(label => {
    if (label.textContent.replace(/\s/g, '') !== text) return false;
    const inputs = label.closest('.el-form-item')?.querySelectorAll('input:not([type="hidden"])');
    return inputs && [...inputs].some(input => isVisible(input)
      && (!input.checkVisibility || input.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
  }));
}

// 交行 2027 年单页预约表单。通过官网控件选择并核对已选网点的额度。
async function fillBankcommForm(profile, runId) {
  const catalog = BRANCH_CATALOG.bankcomm;
  const branchName = String(profile.branches?.bankcomm || '').trim();
  const branch = catalog.branches.find(entry => entry.name === branchName);
  const filled = [];
  const missing = [];
  const route = window.location.href;
  const active = () => isCurrentRun(runId) && window.location.href === route;
  let quota = null;

  // 控件选中后 Vue 可能重新渲染，菜单也可能要等官网返回。
  async function waitFor(read, timeout = 8000) {
    const until = Date.now() + timeout;
    do {
      if (!active()) throw new Error('cancelled');
      const result = read();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 80));
    } while (Date.now() < until);
    return null;
  }

  function noticeOpen() {
    return [...document.querySelectorAll('[role="dialog"], .el-message-box__wrapper, .el-dialog__wrapper')]
      .some(el => isVisible(el));
  }

  async function afterNotice() {
    if (!active()) throw new Error('cancelled');
    if (!noticeOpen()) return;
    showPageStatus('请阅读并处理交行弹窗，关闭后会继续填写。', 'pending');
    if (!await waitFor(() => !noticeOpen(), 120000)) throw new Error('notice');
  }

  function picker(hint) {
    return [...document.querySelectorAll('.el-select input')].find(input =>
      input.placeholder === hint && !input.disabled && isVisible(input));
  }

  function detailValue(label) {
    const row = [...document.querySelectorAll('.el-form-item__label')].find(el =>
      isVisible(el) && el.textContent.replace(/\s/g, '') === label);
    return row?.closest('.el-form-item')?.querySelector('.el-form-item__content')
      ?.textContent.replace(/\s/g, '') ?? null;
  }

  function confirmedQuota() {
    if (!branch || detailValue('网点地址') !== branch.address) return null;
    const text = detailValue('网点可预约数量');
    if (!text || !/^\d+(?:,\d{3})*$/.test(text)) return null;
    return Number(text.replace(/,/g, ''));
  }

  async function choose(hint, target, isBranch = false) {
    if (!target) return false;
    await afterNotice();
    const input = await waitFor(() => picker(hint));
    if (!input) return false;
    const alreadyChosen = input.value.trim() === target;
    if (alreadyChosen && (!isBranch || confirmedQuota() !== null)) return true;
    const openMenus = () => [...document.querySelectorAll('.el-select-dropdown')].filter(isVisible);
    const openBefore = new Set(openMenus());
    const wrapper = input.closest('.el-select');
    const expanded = () => input.getAttribute('aria-expanded') === 'true'
      || Boolean(wrapper.querySelector('.el-select__caret.is-reverse'));
    const wasOpen = expanded();
    if (!wasOpen) input.click();
    const match = await waitFor(() => {
      const roots = openMenus();
      const id = input.getAttribute('aria-controls') || input.getAttribute('aria-owns');
      const linked = id && document.getElementById(id)?.closest('.el-select-dropdown');
      let menus = roots.filter(menu => menu === linked || wrapper.contains(menu) || !openBefore.has(menu));
      if (!menus.length && wasOpen && roots.length === 1) menus = roots;
      if (menus.length !== 1) return null;
      const options = [...menus[0].querySelectorAll('.el-select-dropdown__item, [role="option"]')];
      const exact = options.filter(option => {
        const label = option.querySelector('[title]')?.getAttribute('title') || option.textContent;
        return label.trim() === target && isVisible(option);
      });
      return exact.length === 1 ? exact[0] : null;
    });
    if (isBranch && match) {
      const remaining = match.textContent.match(/剩余\s*([\d,]+)/);
      if (remaining) quota = Number(remaining[1].replace(/,/g, ''));
    }
    if (!match || match.matches('.is-disabled, [aria-disabled="true"], [disabled]')) {
      if (expanded()) input.click();
      return false;
    }
    if (alreadyChosen && match.matches('.selected, [aria-selected="true"]')) {
      if (expanded()) input.click();
    } else {
      match.click();
    }
    return Boolean(await waitFor(() => picker(hint)?.value.trim() === target, 1500));
  }

  function matchesField(control, kind, target) {
    if (!control || !target) return false;
    const clean = value => {
      const text = String(value).replace(/\s/g, '').toUpperCase();
      if (kind !== 'date') return text;
      return bankcommDateText(text) || text;
    };
    return clean(control.value) === clean(target);
  }

  try {
    showPageStatus('正在填写交行预约表单…', 'pending');
    const path = [
      ['请选择省', catalog.province, '省份'],
      ['请选择市', catalog.city, '城市'],
      ['请选择区', branch?.district || profile.district || picker('请选择区')?.value, '区县'],
      ['请选择预约兑换的网点', branchName, '网点']
    ];
    for (const [hint, target, label] of path) {
      if (!branchName) break;
      if (!await choose(hint, target, label === '网点')) {
        missing.push(label);
        break;
      }
    }
    await afterNotice();
    // 有的网点会在选定后异步刷新日期、数量并显示业务提示。
    const fields = {
      name: profile.userName, idCard: profile.idCard, phone: profile.phone,
      quantity: profile.appointmentQuantity
    };
    for (const [kind, target] of Object.entries(fields)) {
      await afterNotice();
      const control = findField(kind);
      if (!control || control.readOnly || !target || matchesField(control, kind, target)) continue;
      control.focus();
      setControlValue(control, String(target), true);
      control.blur();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    await afterNotice();
    const pathMatches = () => path.every(([hint, target]) => target && picker(hint)?.value.trim() === target);
    let detailsPending = false;
    if (branch && !missing.length && pathMatches() && detailValue('网点可预约数量') !== null) {
      // 切换网点时名称先变，地址和额度可能稍后才到。0 也是有效的返回值。
      await waitFor(() => !pathMatches() || confirmedQuota() !== null || noticeOpen(), 2000);
      await afterNotice();
      const currentQuota = confirmedQuota();
      detailsPending = currentQuota === null;
      quota = currentQuota ?? quota;
    }
    const selected = Boolean(branchName && !missing.length && pathMatches());
    if (selected) filled.push('网点');
    else if (!missing.includes('网点')) missing.push('网点');
    const dateControl = findField('date');
    const dateTarget = profile.appointmentDate || bankcommDateText(dateControl?.value);
    let datePicked = false;
    if (dateControl && dateTarget) {
      if (dateControl.closest('.el-date-editor')) {
        datePicked = await setBankcommPickerDate(dateControl, dateTarget, waitFor);
      } else if (dateControl.type === 'date' && !dateControl.disabled && !dateControl.readOnly) {
        setControlValue(dateControl, dateTarget, true);
        datePicked = matchesField(findField('date'), 'date', dateTarget);
      }
    }
    await afterNotice();
    const verificationReady = datePicked && await waitFor(bankcommVerificationVisible, 4000);
    const finalDate = findField('date');
    const dateAccepted = datePicked && matchesField(finalDate, 'date', dateTarget)
      && !finalDate.closest('.el-form-item.is-error') && finalDate.getAttribute('aria-invalid') !== 'true';
    const dateStatus = dateAccepted ? 'selected' : dateTarget ? 'missing' : 'unset';
    for (const [kind, target] of Object.entries(fields)) {
      const control = findField(kind);
      const errorRow = control?.closest('.el-form-item.is-error');
      const quotaOnly = kind === 'quantity' && selected && quota === 0
        && errorRow?.querySelector('.el-form-item__error')?.textContent.replace(/\s/g, '') === '可预约数量为0';
      const valueMatches = matchesField(control, kind, target);
      const accepted = valueMatches && (quotaOnly || (!errorRow && control.getAttribute('aria-invalid') !== 'true'));
      (accepted ? filled : missing).push(fieldLabel(kind));
    }
    (dateAccepted ? filled : missing).push(fieldLabel('date'));
    let quotaMessage = '';
    if (quota !== null && quota < Number(profile.appointmentQuantity)) {
      quotaMessage = `官网显示“${branchName}”剩余 ${quota}，少于预约数量 ${profile.appointmentQuantity}。`;
    }
    const verificationPending = dateAccepted && !verificationReady;
    const review = missing.length > 0 || Boolean(quotaMessage) || detailsPending || verificationPending;
    const reminder = [
      quotaMessage,
      detailsPending ? '请核对官网更新后的网点地址和额度。' : '',
      verificationPending ? '日期已确认，官网尚未显示完整的附加码和短信验证码输入框。请核对表单提示。' : '',
      missing.length ? '请核对未填妥的项目。' : '',
      review ? '' : '请在官网完成所需验证，核对后手动提交。'
    ].join('');
    showPageStatus(`${filled.length ? '已填写' + filled.join('、') + '。' : ''}${reminder}`, review ? 'warning' : 'ready');
    return { success: true, bankName: catalog.label, filled, missing, dateStatus,
      branchStatus: selected ? 'selected' : branchName ? 'missing' : 'unset',
      stepStatus: review ? 'needs-review' : 'complete', reminder };
  } catch (error) {
    if (error.message === 'cancelled') return { success: false, message: '页面或当前回填任务已切换。' };
    if (error.message === 'notice') return { success: false, message: '请处理交行页面上的弹窗后再次回填。' };
    throw error;
  }
}
