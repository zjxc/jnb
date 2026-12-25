(function (JNB) {
  const FIND_FIELD_OPTIONS = {
    strictVisibility: true,
    getLabelText(control) {
      return (control.closest('.el-form-item')?.querySelector('label')?.textContent
        || JNB.dom.nearbyLabelText(control)).replace(/\s/g, '');
    },
    shouldSkipLabelCandidate({ kind, attributes, labelText }) {
      if (kind === 'idCard' && /证件类型/.test(labelText)) return true;
      if (kind === 'branch' && /分行|省市区/.test(attributes)) return true;
      return false;
    }
  };

  function findBankcommField(bank, kind, includeDisabled = false) {
    return JNB.dom.findField(bank, kind, {
      ...FIND_FIELD_OPTIONS,
      includeDisabled
    });
  }

  function isBankcommOrderPage() {
    return window.location.pathname === '/personbank/commemorativeOrderCoins/index.html'
      && /^#\/order(?:-coins)?(?:[/?]|$)/.test(window.location.hash);
  }

  function isBankcommSinglePageForm() {
    return /^#\/order-coins(?:[/?]|$)/.test(window.location.hash)
      && Boolean(document.querySelector('.el-select input[placeholder="请选择省"]'));
  }

  function dispatchMouseSequence(target, types) {
    const MouseCtor = typeof MouseEvent === 'function' ? MouseEvent : Event;
    const PointerCtor = typeof PointerEvent === 'function' ? PointerEvent : MouseCtor;
    for (const type of types) {
      const Ctor = type.startsWith('pointer') ? PointerCtor : MouseCtor;
      const buttons = type.endsWith('down') ? 1 : 0;
      target.dispatchEvent(new Ctor(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        buttons
      }));
    }
  }

  function safeRelatedTarget(target) {
    if (!target) return null;
    if (typeof EventTarget === 'function' && !(target instanceof EventTarget)) return null;
    return target;
  }

  function focusControl(control) {
    if (!control || control.disabled) return;
    const previous = document.activeElement;
    const shouldBlurPrevious = Boolean(
      previous && previous !== control && previous !== document.body && previous !== document.documentElement
    );
    let blurFired = false;
    let focusFired = false;
    const onBlur = () => { blurFired = true; };
    const onFocus = () => { focusFired = true; };

    if (shouldBlurPrevious) previous.addEventListener('blur', onBlur, true);
    control.addEventListener('focus', onFocus, true);
    try {
      control.focus({ preventScroll: true });
    } catch {
      control.focus();
    } finally {
      if (shouldBlurPrevious) previous.removeEventListener('blur', onBlur, true);
      control.removeEventListener('focus', onFocus, true);
    }

    // 扩展弹窗打开时银行页未获得窗口焦点，Chromium 的 el.focus() 不会派发 focus/blur 事件，需补发以触发 Vue/Element UI 懒加载。
    const FocusCtor = typeof FocusEvent === 'function' ? FocusEvent : Event;
    if (shouldBlurPrevious && !blurFired) {
      const nextTarget = safeRelatedTarget(control);
      previous.dispatchEvent(new FocusCtor('blur', { bubbles: false, cancelable: false, relatedTarget: nextTarget }));
      previous.dispatchEvent(new FocusCtor('focusout', { bubbles: true, cancelable: false, relatedTarget: nextTarget }));
    }
    if (!focusFired) {
      const prevTarget = safeRelatedTarget(shouldBlurPrevious ? previous : null);
      control.dispatchEvent(new FocusCtor('focus', { bubbles: false, cancelable: false, relatedTarget: prevTarget }));
      control.dispatchEvent(new FocusCtor('focusin', { bubbles: true, cancelable: false, relatedTarget: prevTarget }));
    }
  }

  function blurControl(control) {
    if (!control) return;
    let blurFired = false;
    const onBlur = () => { blurFired = true; };
    control.addEventListener('blur', onBlur, true);
    try {
      control.blur();
    } finally {
      control.removeEventListener('blur', onBlur, true);
    }
    if (!blurFired) {
      const FocusCtor = typeof FocusEvent === 'function' ? FocusEvent : Event;
      control.dispatchEvent(new FocusCtor('blur', { bubbles: false, cancelable: false }));
      control.dispatchEvent(new FocusCtor('focusout', { bubbles: true, cancelable: false }));
    }
  }

  function bankcommDateText(value) {
    const parts = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(String(value ?? '').replace(/\s/g, ''));
    return parts ? [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-') : '';
  }

  async function setBankcommPickerDate(input, target, waitFor, ctx) {
    const dom = JNB.dom;
    const iso = bankcommDateText(target);
    if (!iso || input.disabled) return false;
    if (input.readOnly) return selectBankcommCalendarDate(input, iso, waitFor, ctx);

    const url = window.location.href;
    const stillEditing = () => ctx.isCurrentRun() && window.location.href === url
      && input.isConnected && document.activeElement === input;
    const panelOpen = () => [...document.querySelectorAll('.el-date-picker')].some(el => dom.isVisible(el));

    function press(key, keyCode) {
      // Element UI 使用 keyCode。取消浏览器默认动作，回车只用于确认日期。
      const event = new KeyboardEvent('keydown', { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true });
      event.preventDefault();
      const editor = input.closest('.el-date-editor');
      const stopAtEditor = e => e.stopPropagation();
      if (editor) editor.addEventListener('keydown', stopAtEditor);
      try {
        input.dispatchEvent(event);
      } finally {
        if (editor) editor.removeEventListener('keydown', stopAtEditor);
      }
    }

    if (document.activeElement === input && !panelOpen()) blurControl(input);
    focusControl(input);
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!stillEditing()) return false;
    dom.setControlValue(input, iso, false);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    // 等本轮输入同步到表单，再回车结束编辑，官网才能收到带新日期的变更通知。
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!stillEditing()) return false;
    press('Enter', 13);
    await Promise.resolve();

    const accepted = await waitFor(() => {
      const current = findBankcommField(ctx.bank, 'date');
      return current && document.activeElement !== current && !panelOpen() && bankcommDateText(current.value) === iso;
    }, 1200);
    if (!accepted && stillEditing() && panelOpen()) press('Escape', 27);
    return Boolean(accepted);
  }

  async function selectBankcommCalendarDate(input, target, waitFor, ctx) {
    const dom = JNB.dom;
    const iso = bankcommDateText(target);
    if (!iso || input.disabled) return false;
    const [year, month, day] = iso.split('-').map(Number);
    const desiredMonth = year * 12 + month - 1;
    const panels = () => [...document.querySelectorAll('.el-date-picker')].filter(el => dom.isVisible(el));
    const readPanel = () => {
      const visible = panels();
      if (visible.length !== 1) return null;
      const panel = visible[0];
      const header = panel.querySelector('.el-date-picker__header')?.textContent.replace(/\s/g, '');
      const parts = /^(\d{4})年(\d{1,2})月$/.exec(header || '');
      return parts ? { panel, monthIndex: Number(parts[1]) * 12 + Number(parts[2]) - 1 } : null;
    };

    if (!panels().length) {
      focusControl(input);
      // Element UI 通常在 focus 时打开。某些版本绑定 click，或输入框本来就有焦点。
      await Promise.resolve();
      if (!panels().length) input.click();
    }
    let state = await waitFor(readPanel, 1500);
    for (let moves = 0; state && state.monthIndex !== desiredMonth && moves < 12; moves += 1) {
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
      && dom.isVisible(cell) && cell.textContent.trim() === String(day));
    if (days.length !== 1) return false;
    (days[0].querySelector('span') || days[0]).click();
    return Boolean(await waitFor(
      () => !panels().length && bankcommDateText(findBankcommField(ctx.bank, 'date')?.value) === iso,
      2000
    ));
  }

  function bankcommVerificationVisible() {
    const dom = JNB.dom;
    const rows = [...document.querySelectorAll('.el-form-item__label')];
    return ['附加码', '短信验证码'].every(text => rows.some(label => {
      if (label.textContent.replace(/\s/g, '') !== text) return false;
      const inputs = label.closest('.el-form-item')?.querySelectorAll('input:not([type="hidden"])');
      return inputs && [...inputs].some(input => dom.isVisible(input, true));
    }));
  }

  // 交行 2027 年单页预约表单。通过官网控件选择并核对已选网点的额度。
  async function fillBankcommSinglePageForm(profile, ctx) {
    const dom = JNB.dom;
    const bank = ctx.bank;
    const branchName = String(profile.branches?.bankcomm || '').trim();
    const branch = JNB.findConfiguredBranch('bankcomm', branchName);
    const filled = [];
    const missing = [];
    const route = window.location.href;
    const active = () => ctx.isCurrentRun() && window.location.href === route;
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
        .some(el => dom.isVisible(el));
    }

    async function afterNotice() {
      if (!active()) throw new Error('cancelled');
      if (!noticeOpen()) return;
      ctx.showStatus('请阅读并处理交行弹窗，关闭后会继续填写。', 'pending');
      if (!await waitFor(() => !noticeOpen(), 120000)) throw new Error('notice');
    }

    function picker(hint) {
      return [...document.querySelectorAll('.el-select input')].find(input =>
        input.placeholder === hint && !input.disabled && dom.isVisible(input));
    }

    function detailValue(label) {
      const row = [...document.querySelectorAll('.el-form-item__label')].find(el =>
        dom.isVisible(el) && el.textContent.replace(/\s/g, '') === label);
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
      const openMenus = () => [...document.querySelectorAll('.el-select-dropdown')].filter(el => dom.isVisible(el));
      const openBefore = new Set(openMenus());
      const wrapper = input.closest('.el-select');
      const isExpanded = (elInput = input, elWrapper = wrapper) => elInput.getAttribute('aria-expanded') === 'true'
        || Boolean(elWrapper?.querySelector('.el-select__caret.is-reverse'));
      const wasOpen = isExpanded();

      function findMenu(elInput = input, elWrapper = wrapper) {
        const roots = openMenus();
        const id = elInput.getAttribute('aria-controls') || elInput.getAttribute('aria-owns');
        const linked = id && document.getElementById(id)?.closest('.el-select-dropdown');
        let menus = roots.filter(menu => menu === linked || elWrapper?.contains(menu) || !openBefore.has(menu));
        if (!menus.length && (wasOpen || isExpanded(elInput, elWrapper)) && roots.length === 1) menus = roots;
        return menus.length === 1 ? menus[0] : null;
      }

      async function openSelect(elInput, elWrapper) {
        dispatchMouseSequence(elInput, ['pointerdown', 'mousedown']);
        focusControl(elInput);
        dispatchMouseSequence(elInput, ['pointerup', 'mouseup']);
        elInput.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!active()) throw new Error('cancelled');
        if (!isExpanded(elInput, elWrapper) && !findMenu(elInput, elWrapper)) {
          elInput.click();
        }
      }

      function findOption() {
        const currentInput = picker(hint) || input;
        const currentWrapper = currentInput.closest('.el-select') || wrapper;
        const menu = findMenu(currentInput, currentWrapper);
        if (!menu) return null;
        const options = [...menu.querySelectorAll('.el-select-dropdown__item, [role="option"]')];
        const exact = options.filter(option => {
          const label = option.querySelector('[title]')?.getAttribute('title') || option.textContent;
          return label.trim() === target && dom.isVisible(option);
        });
        return exact.length === 1 ? exact[0] : null;
      }

      if (!wasOpen) {
        await openSelect(input, wrapper);
      } else {
        focusControl(input);
      }

      let match = await waitFor(findOption, 2000);
      if (!match) {
        const currentInput = picker(hint) || input;
        const currentWrapper = currentInput.closest('.el-select') || wrapper;
        const menu = findMenu(currentInput, currentWrapper);
        const hasVisibleOptions = Boolean(menu
          && [...menu.querySelectorAll('.el-select-dropdown__item, [role="option"]')]
            .some(option => dom.isVisible(option)));
        const isLoading = Boolean(menu && /加载中|loading/i.test(menu.textContent || ''));
        if (!hasVisibleOptions && !isLoading) {
          focusControl(currentInput);
          if (!isExpanded(currentInput, currentWrapper) && !findMenu(currentInput, currentWrapper)) {
            await openSelect(currentInput, currentWrapper);
          } else {
            await new Promise(resolve => setTimeout(resolve, 250));
            if (!active()) throw new Error('cancelled');
            const menuAfterFocus = findMenu(currentInput, currentWrapper);
            const loadedAfterFocus = Boolean(menuAfterFocus
              && [...menuAfterFocus.querySelectorAll('.el-select-dropdown__item, [role="option"]')]
                .some(option => dom.isVisible(option)));
            if (!loadedAfterFocus) {
              currentInput.click();
              await new Promise(resolve => setTimeout(resolve, 80));
              if (!active()) throw new Error('cancelled');
              if (!findOption() && (isExpanded(currentInput, currentWrapper) || findMenu(currentInput, currentWrapper))) {
                currentInput.click();
                await new Promise(resolve => setTimeout(resolve, 80));
                if (!active()) throw new Error('cancelled');
              }
              if (!findOption() && !isExpanded(currentInput, currentWrapper) && !findMenu(currentInput, currentWrapper)) {
                await openSelect(currentInput, currentWrapper);
              }
            }
          }
        }
        match = await waitFor(findOption, 6000);
      }
      if (isBranch && match) {
        const remaining = match.textContent.match(/剩余\s*([\d,]+)/);
        if (remaining) quota = Number(remaining[1].replace(/,/g, ''));
      }
      const latestInput = picker(hint) || input;
      const latestWrapper = latestInput.closest('.el-select') || wrapper;
      if (!match || match.matches('.is-disabled, [aria-disabled="true"], [disabled]')) {
        if (isExpanded(latestInput, latestWrapper)) latestInput.click();
        return false;
      }
      if (alreadyChosen && match.matches('.selected, [aria-selected="true"]')) {
        if (isExpanded(latestInput, latestWrapper)) latestInput.click();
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
      ctx.showStatus('正在填写交行预约表单…', 'pending');
      const path = [
        ['请选择省', bank.region.province, '省份'],
        ['请选择市', bank.region.city, '城市'],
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
        name: profile.userName,
        idCard: profile.idCard,
        phone: profile.phone,
        quantity: profile.appointmentQuantity
      };
      for (const [kind, target] of Object.entries(fields)) {
        await afterNotice();
        const control = findBankcommField(bank, kind);
        if (!control || control.readOnly || !target || matchesField(control, kind, target)) continue;
        focusControl(control);
        dom.setControlValue(control, String(target), true);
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

      const dateControl = findBankcommField(bank, 'date');
      const dateTarget = profile.appointmentDate || bankcommDateText(dateControl?.value);
      let datePicked = false;
      if (dateControl && dateTarget) {
        if (dateControl.closest('.el-date-editor')) {
          datePicked = await setBankcommPickerDate(dateControl, dateTarget, waitFor, ctx);
        } else if (dateControl.type === 'date' && !dateControl.disabled && !dateControl.readOnly) {
          dom.setControlValue(dateControl, dateTarget, true);
          datePicked = matchesField(findBankcommField(bank, 'date'), 'date', dateTarget);
        }
      }
      await afterNotice();
      const verificationReady = datePicked && await waitFor(bankcommVerificationVisible, 4000);
      const finalDate = findBankcommField(bank, 'date');
      const dateAccepted = datePicked && matchesField(finalDate, 'date', dateTarget)
        && !finalDate.closest('.el-form-item.is-error') && finalDate.getAttribute('aria-invalid') !== 'true';
      const dateStatus = dateAccepted ? 'selected' : dateTarget ? 'missing' : 'unset';
      for (const [kind, target] of Object.entries(fields)) {
        const control = findBankcommField(bank, kind);
        const errorRow = control?.closest('.el-form-item.is-error');
        const quotaOnly = kind === 'quantity' && selected && quota === 0
          && errorRow?.querySelector('.el-form-item__error')?.textContent.replace(/\s/g, '') === '可预约数量为0';
        const valueMatches = matchesField(control, kind, target);
        const accepted = valueMatches && (quotaOnly || (!errorRow && control.getAttribute('aria-invalid') !== 'true'));
        (accepted ? filled : missing).push(dom.fieldLabel(kind));
      }
      (dateAccepted ? filled : missing).push(dom.fieldLabel('date'));

      const captchaResult = await fillBankcommCaptcha(ctx);
      if (captchaResult?.status === 'filled') {
        filled.push(captchaResult.label || '附加码');
      }

      let quotaMessage = '';
      if (quota !== null && quota < Number(profile.appointmentQuantity)) {
        quotaMessage = `官网显示“${branchName}”剩余 ${quota}，少于预约数量 ${profile.appointmentQuantity}。`;
      }
      const verificationPending = dateAccepted && !verificationReady;
      const review = missing.length > 0 || Boolean(quotaMessage) || detailsPending || verificationPending;
      const defaultVerifyReminder = captchaResult?.status === 'filled'
        ? `已自动识别附加码（${captchaResult.text}），请核对并完成短信验证后手动提交。`
        : captchaResult?.status === 'offline'
          ? '本机识别服务未启动，请在官网完成附加码与短信验证，核对后手动提交。'
          : captchaResult?.status === 'failed'
            ? '附加码自动识别失败，请在官网手动输入附加码并完成验证后提交。'
            : '请在官网完成所需验证，核对后手动提交。';
      const reminder = [
        quotaMessage,
        detailsPending ? '请核对官网更新后的网点地址和额度。' : '',
        verificationPending ? '日期已确认，官网尚未显示完整的附加码和短信验证码输入框。请核对表单提示。' : '',
        missing.length ? '请核对未填妥的项目。' : '',
        review ? '' : defaultVerifyReminder
      ].join('');
      ctx.showStatus(`${filled.length ? '已填写' + filled.join('、') + '。' : ''}${reminder}`, review ? 'warning' : 'ready');
      return {
        success: true,
        bankName: bank.label,
        filled,
        missing,
        dateStatus,
        branchStatus: selected ? 'selected' : branchName ? 'missing' : 'unset',
        captchaStatus: captchaResult?.status || 'skipped',
        captchaText: captchaResult?.text || '',
        captchaLabel: captchaResult?.label || '附加码',
        stepStatus: review ? 'needs-review' : 'complete',
        reminder
      };
    } catch (error) {
      if (error.message === 'cancelled') return { success: false, message: '页面或当前回填任务已切换。' };
      if (error.message === 'notice') return { success: false, message: '请处理交行页面上的弹窗后再次回填。' };
      throw error;
    }
  }

  async function selectBankcommBranch({ control, configuredBranch, branchName, ctx, find }) {
    const dom = JNB.dom;
    const target = configuredBranch?.name || branchName;
    if (!control || !ctx.isCurrentRun()) return 'missing';

    if (control.tagName === 'SELECT') {
      const matches = [...control.options].filter(option =>
        option.textContent.trim() === target && option.value && !option.disabled
        && !option.closest('optgroup[disabled]')
      );
      if (matches.length !== 1) return 'missing';
      if (control.selectedOptions[0] !== matches[0]) dom.selectNativeOption(control, matches[0]);
      await Promise.resolve();
      return find('branch')?.selectedOptions?.[0]?.textContent.trim() === target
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
    const current = find('branch');
    if (!current || !ctx.isCurrentRun()) return 'missing';
    const addressMatches = configuredBranch?.address && [...document.querySelectorAll('.el-form-item, .form-row, tr')]
      .some(row => dom.isVisible(row) && /网点地址|预约地址/.test(row.innerText)
        && row.innerText.includes(configuredBranch.address));
    if (current.value?.trim() === target && (selected() || addressMatches
      || (clicked && previousValue !== target))) {
      return 'selected';
    }
    if (current.tagName === 'INPUT' && !current.readOnly && !dom.isAutocompleteControl(current)
      && !current.list && !wrapper) {
      if (current.value !== target) dom.setControlValue(current, target, true);
      return current.value === target ? 'typed' : 'missing';
    }
    return 'missing';
  }

  function findVisibleStepButton() {
    const dom = JNB.dom;
    const candidates = [...document.querySelectorAll(
      'button, [role="button"], input[type="button"], input[type="submit"]'
    )].filter(el => dom.isVisible(el));
    return candidates.find(control => {
      const label = String(control.textContent || control.value || control.getAttribute('aria-label') || '')
        .replace(/\s+/g, '')
        .trim();
      return /^(下一步|下一页|继续)$/.test(label);
    }) || null;
  }

  async function continueBankcommOrder(profile, filled, missing, ctx, find) {
    const nextButton = findVisibleStepButton();
    if (!nextButton) return 'next-step';

    nextButton.click();
    const personalFields = await JNB.dom.waitForCondition(() => {
      const controls = ['name', 'idCard', 'phone'].map(kind => find(kind));
      return controls.every(Boolean) ? controls : null;
    }, 7000, ctx.isCurrentRun);
    if (!personalFields || !ctx.isCurrentRun()) return 'next-step';

    const personalValues = {
      name: profile.userName,
      idCard: profile.idCard,
      phone: profile.phone
    };
    for (const [kind, value] of Object.entries(personalValues)) {
      JNB.genericForm.fillImmediateField(find, kind, value, filled, missing);
    }
    return 'personal-info';
  }

  function validateRequiredRegions({ region, branchControl, missing, ctx, find }) {
    if (!branchControl) return;
    const dom = JNB.dom;
    const bank = ctx.bank;
    const expected = {
      province: bank.region.province,
      city: bank.region.city,
      district: region.district
    };
    for (const [kind, target] of Object.entries(expected)) {
      const control = find(kind);
      if (!control || !(control.required || control.getAttribute('aria-required') === 'true'
        || control.closest('.el-form-item.is-required'))) continue;
      const value = String(control.selectedOptions?.[0]?.textContent || control.value || '').trim();
      const isDivision = kind === 'province' && control.placeholder?.includes('分行');
      if (!value || /请选择/.test(value) || (target && value !== target
        && !(isDivision && value === bank.region.division))) {
        missing.push(isDivision ? '分行' : dom.fieldLabel(kind));
      }
    }
  }

  function findBankcommCaptchaInput(bank) {
    const dom = JNB.dom;
    return JNB.ocr.findCaptchaInput({
      selectors: bank.selectors?.captchaInput || [],
      strictVisibility: true,
      labelPattern: /附加码|图形验证码|图片验证码/i,
      getLabelText(control) {
        return [
          control.closest('.el-form-item')?.querySelector('label')?.textContent || '',
          control.placeholder || '',
          control.getAttribute('aria-label') || '',
          dom.nearbyLabelText(control)
        ].join(' ');
      }
    });
  }

  function findBankcommCaptchaImage(bank, input) {
    const row = input?.closest('.el-form-item');
    if (row) {
      const rowMedia = [...row.querySelectorAll('img, canvas')].find(el => JNB.dom.isVisible(el, true));
      if (rowMedia) return rowMedia;
    }
    return JNB.ocr.findCaptchaImageNear(input, {
      selectors: bank.selectors?.captchaImage || [],
      containerSelectors: ['.el-form-item', '.el-row', '.form-row'],
      strictVisibility: true
    });
  }

  function fillBankcommCaptcha(ctx) {
    if (!JNB.ocr) return Promise.resolve({ status: 'skipped', text: '', label: '附加码' });
    const bank = ctx.bank;
    return JNB.ocr.fillCaptcha({
      ctx,
      label: '附加码',
      charsetRange: 6,
      minLength: 4,
      maxLength: 6,
      strictVisibility: true,
      findInput: () => findBankcommCaptchaInput(bank),
      findImage: input => findBankcommCaptchaImage(bank, input),
      applyValue(input, text) {
        focusControl(input);
        JNB.dom.setControlValue(input, text, true);
        blurControl(input);
      }
    });
  }

  function fillBankcommLegacyForm(profile, ctx) {
    const dom = JNB.dom;
    return JNB.genericForm.fillAppointment(profile, ctx, {
      findFieldOptions: FIND_FIELD_OPTIONS,
      includeDisabledBranchOnDetect: true,
      regionFields: [],
      waitForBranchControl: false,
      isPersonalOnlyStep({ branchControl, personalFields }) {
        return !branchControl && personalFields.every(Boolean);
      },
      async chooseControlValue({ control, target, kind }) {
        if (kind !== 'date' || control.tagName !== 'INPUT') return undefined;
        if (control.closest('.el-date-editor')) {
          return setBankcommPickerDate(
            control,
            target,
            (read, timeout) => dom.waitForCondition(read, timeout, ctx.isCurrentRun),
            ctx
          );
        }
        if (control.value === target) return true;
        if (!control.readOnly && control.type === 'date') {
          dom.setControlValue(control, target, true);
          await Promise.resolve();
          return findBankcommField(ctx.bank, 'date')?.value === target;
        }
        return undefined;
      },
      chooseBranch: selectBankcommBranch,
      afterFill: validateRequiredRegions,
      async afterResolve({ branchControl, personalFields, result, filled, missing, find }) {
        if (branchControl && personalFields.every(control => !control)) {
          return result?.branchStatus === 'selected' && missing.length === 0 && ctx.isCurrentRun()
            ? continueBankcommOrder(profile, filled, missing, ctx, find)
            : 'needs-review';
        }
        return 'complete';
      },
      fillCaptcha: ({ ctx: formCtx }) => fillBankcommCaptcha(formCtx)
    });
  }

  JNB.registerBankForm('bankcomm', {
    async fill(profile, ctx) {
      if (!isBankcommOrderPage()) {
        return { success: false, message: '请进入交行纪念币预约表单后再填写。' };
      }
      if (isBankcommSinglePageForm()) {
        return fillBankcommSinglePageForm(profile, ctx);
      }
      return fillBankcommLegacyForm(profile, ctx);
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
