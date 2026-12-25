(function (JNB) {
  function fillImmediateField(find, kind, value, filled, missing) {
    const dom = JNB.dom;
    const control = find(kind);
    if (!control) return;
    if (!value) {
      missing.push(dom.fieldLabel(kind));
      return;
    }

    if (control.tagName === 'SELECT') {
      const option = dom.findSelectOption(control, value, kind === 'quantity');
      if (!option) {
        missing.push(dom.fieldLabel(kind));
        return;
      }
      dom.selectNativeOption(control, option);
      filled.push(dom.fieldLabel(kind));
      return;
    }

    if (control.readOnly) {
      missing.push(dom.fieldLabel(kind));
      return;
    }

    dom.setControlValue(control, value, true);
    filled.push(dom.fieldLabel(kind));
  }

  async function chooseControlValue(control, target, kind, ctx, hooks = {}) {
    const dom = JNB.dom;
    if (!target || !ctx.isCurrentRun()) return false;

    if (typeof hooks.chooseControlValue === 'function') {
      const customResult = await hooks.chooseControlValue({ control, target, kind, ctx });
      if (typeof customResult === 'boolean') return customResult;
    }

    const isCustomSelect = typeof hooks.isCustomSelectControl === 'function'
      && hooks.isCustomSelectControl(control);
    const optionQuery = hooks.optionQuery || {};

    if (isCustomSelect) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        control.click();
        const option = await dom.waitForVisibleOption(
          target,
          7000,
          ctx.isCurrentRun,
          kind,
          control,
          optionQuery
        );
        if (option && ctx.isCurrentRun()) {
          option.click();
          return true;
        }
      }
      return false;
    }

    if (control.tagName === 'SELECT') {
      const allowQuantity = kind === 'quantity';
      let option = dom.findSelectOption(control, target, allowQuantity);
      if (!option) {
        option = await dom.waitForSelectOption(control, target, 5000, ctx.isCurrentRun, false, allowQuantity);
      }
      if (!option || !ctx.isCurrentRun()) return false;

      if (control.value !== option.value) {
        dom.selectNativeOption(control, option);
      }
      return true;
    }

    if (dom.isAutocompleteControl(control)) {
      if ((control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') && !control.readOnly) {
        dom.setControlValue(control, target, false);
      }
      control.click();
      const option = await dom.waitForVisibleOption(
        target,
        4000,
        ctx.isCurrentRun,
        kind,
        null,
        optionQuery
      );
      if (option && ctx.isCurrentRun()) {
        option.click();
        return true;
      }
      return false;
    }

    if (control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') {
      if (control.readOnly) return false;
      dom.setControlValue(control, target, true);
      return true;
    }

    return false;
  }

  async function chooseBranch(control, branchName, ctx, hooks = {}) {
    const dom = JNB.dom;
    if (!control || !ctx.isCurrentRun()) return 'missing';

    const isCustomSelect = typeof hooks.isCustomSelectControl === 'function'
      && hooks.isCustomSelectControl(control);
    const optionQuery = hooks.optionQuery || {};

    if (isCustomSelect) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        control.click();
        const option = await dom.waitForVisibleOption(
          branchName,
          7000,
          ctx.isCurrentRun,
          'branch',
          control,
          optionQuery
        );
        if (option && ctx.isCurrentRun()) {
          option.click();
          return 'selected';
        }
      }
      return 'missing';
    }

    if (control.tagName === 'SELECT') {
      let option = dom.findSelectOption(control, branchName, false, true);
      if (!option) option = await dom.waitForSelectOption(control, branchName, 9000, ctx.isCurrentRun, true);
      if (!option || !ctx.isCurrentRun()) return 'missing';

      dom.selectNativeOption(control, option);
      return 'selected';
    }

    if (dom.isAutocompleteControl(control)) {
      if ((control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') && !control.readOnly) {
        dom.setControlValue(control, branchName, false);
      }
      control.click();
      const option = await dom.waitForVisibleOption(
        branchName,
        9000,
        ctx.isCurrentRun,
        'branch',
        null,
        optionQuery
      );
      if (!option || !ctx.isCurrentRun()) return 'missing';

      option.click();
      return 'selected';
    }

    if (control.tagName === 'INPUT' || control.tagName === 'TEXTAREA') {
      dom.setControlValue(control, branchName, true);
      return 'typed';
    }

    return 'missing';
  }

  async function resolveRegionAndBranch({
    profile,
    personalValues,
    branchName,
    branchControl,
    quantityControl,
    dateControl,
    isPersonalOnlyStep,
    filled,
    missing,
    ctx,
    find,
    hooks
  }) {
    const dom = JNB.dom;
    const bank = ctx.bank;

    try {
      const configuredBranch = JNB.findConfiguredBranch(bank.key, branchName);
      const region = {
        province: bank.region?.province || '江苏省',
        city: bank.region?.city || '南通市',
        district: String(configuredBranch?.district || profile.district || '').trim()
      };

      const regionFields = Array.isArray(hooks.regionFields)
        ? hooks.regionFields
        : ['province', 'city', 'district'];

      for (const kind of regionFields) {
        if (!ctx.isCurrentRun()) return;
        if (kind === 'district' && !region.district) continue;

        const control = find(kind);
        if (!control) continue;
        await chooseControlValue(control, region[kind], kind, ctx, hooks);
      }

      if (!ctx.isCurrentRun()) return;

      for (const [kind, value] of Object.entries(personalValues)) {
        fillImmediateField(find, kind, value, filled, missing);
      }

      let branchStatus = 'missing';
      if (branchControl && branchName) {
        const shouldWaitBranch = hooks.waitForBranchControl !== false;
        const currentBranchControl = shouldWaitBranch
          ? (await dom.waitForCondition(() => find('branch'), 9000, ctx.isCurrentRun)) || branchControl
          : find('branch');
        const branchResult = typeof hooks.chooseBranch === 'function'
          ? await hooks.chooseBranch({
            control: currentBranchControl,
            configuredBranch,
            branchName,
            ctx,
            find
          })
          : await chooseBranch(currentBranchControl, branchName, ctx, hooks);
        branchStatus = branchResult;
        if (branchResult === 'selected' || branchResult === 'typed') {
          filled.push(dom.fieldLabel('branch'));
        } else {
          missing.push(dom.fieldLabel('branch'));
        }
      } else if (!branchControl && isPersonalOnlyStep) {
        branchStatus = 'step-complete';
      } else if (!branchName) {
        branchStatus = 'unset';
        missing.push(dom.fieldLabel('branch'));
      } else {
        missing.push(dom.fieldLabel('branch'));
      }

      if (!ctx.isCurrentRun()) return;

      let dateStatus = 'not-required';
      if (dateControl) {
        const currentDateControl = (await dom.waitForCondition(
          () => find('date'),
          9000,
          ctx.isCurrentRun
        )) || dateControl;
        if (!profile.appointmentDate) {
          if (currentDateControl && dom.hasSelectedValue(currentDateControl)) {
            dateStatus = 'selected';
          } else {
            dateStatus = 'unset';
            missing.push(dom.fieldLabel('date'));
          }
        } else {
          const dateSelected = Boolean(currentDateControl)
            && await chooseControlValue(currentDateControl, profile.appointmentDate, 'date', ctx, hooks);
          dateStatus = dateSelected ? 'selected' : 'missing';
          if (dateSelected) filled.push(dom.fieldLabel('date'));
          else missing.push(dom.fieldLabel('date'));
        }
      }

      if (!quantityControl) {
        if (branchControl || dateControl) missing.push(dom.fieldLabel('quantity'));
      } else {
        const currentQuantityControl = (await dom.waitForCondition(
          () => find('quantity'),
          9000,
          ctx.isCurrentRun
        )) || quantityControl;
        const quantityTarget = String(profile.appointmentQuantity || '');
        let quantitySelected = Boolean(currentQuantityControl)
          && await chooseControlValue(currentQuantityControl, quantityTarget, 'quantity', ctx, hooks);
        if (!quantitySelected && currentQuantityControl
          && (currentQuantityControl.tagName === 'INPUT' || currentQuantityControl.tagName === 'TEXTAREA')
          && !dom.isAutocompleteControl(currentQuantityControl)
          && !currentQuantityControl.readOnly) {
          dom.setControlValue(currentQuantityControl, quantityTarget, true);
          quantitySelected = true;
        }
        if (quantitySelected) filled.push(dom.fieldLabel('quantity'));
        else missing.push(dom.fieldLabel('quantity'));
      }

      if (!ctx.isCurrentRun()) return;

      if (typeof hooks.afterFill === 'function') {
        hooks.afterFill({ profile, region, branchControl, filled, missing, ctx, find });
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
      ctx.showStatus(statusMessage, complete ? 'ready' : 'warning');
      return { branchStatus, dateStatus };
    } catch (error) {
      if (ctx.isCurrentRun()) {
        ctx.showStatus('个人资料已填，网点查询未完成，请在页面手动选择。', 'warning');
      }
      throw error;
    }
  }

  async function fillAppointment(profile, ctx, hooks = {}) {
    const dom = JNB.dom;
    const bank = ctx.bank;
    const findOpts = hooks.findFieldOptions || {};
    const find = (kind, includeDisabled = false) => dom.findField(bank, kind, {
      ...findOpts,
      includeDisabled
    });

    const branchControl = find('branch', Boolean(hooks.includeDisabledBranchOnDetect));
    const quantityControl = find('quantity');
    const dateControl = find('date');
    const personalFields = ['name', 'idCard', 'phone'].map(kind => find(kind));
    const isPersonalOnlyStep = typeof hooks.isPersonalOnlyStep === 'function'
      ? hooks.isPersonalOnlyStep({ branchControl, personalFields })
      : false;
    const isAppointmentForm = Boolean((branchControl && quantityControl && dateControl) || isPersonalOnlyStep);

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

    const branchName = String(profile.branches?.[bank.key] || '').trim();
    ctx.showStatus('正在填写资料并匹配预约网点…', 'pending');

    const result = await resolveRegionAndBranch({
      profile,
      personalValues,
      branchName,
      branchControl,
      quantityControl,
      dateControl,
      isPersonalOnlyStep,
      filled,
      missing,
      ctx,
      find,
      hooks
    });

    if (!ctx.isCurrentRun()) {
      return { success: false, message: '已开始新一轮填写。' };
    }

    let stepStatus = 'complete';
    if (typeof hooks.afterResolve === 'function') {
      const nextStepStatus = await hooks.afterResolve({
        profile,
        branchControl,
        personalFields,
        result,
        filled,
        missing,
        ctx,
        find
      });
      if (nextStepStatus) stepStatus = nextStepStatus;
    }

    let captchaResult = null;
    if (typeof hooks.fillCaptcha === 'function' && ctx.isCurrentRun()) {
      captchaResult = await hooks.fillCaptcha({
        profile,
        bank,
        ctx,
        find,
        filled,
        missing,
        result,
        stepStatus
      });
      if (captchaResult?.status === 'filled') {
        filled.push(captchaResult.label || '图形验证码');
      }
    }

    const captchaLabel = captchaResult?.label || '图形验证码';
    const captchaReminder = captchaResult?.status === 'filled'
      ? `已自动识别${captchaLabel}（${captchaResult.text}），请核对并完成短信验证与服务须知确认后再提交。`
      : captchaResult?.status === 'offline'
        ? '本机识别服务未启动，验证码、短信验证和服务须知确认请手动完成，检查后再提交。'
        : captchaResult?.status === 'failed'
          ? `${captchaLabel}自动识别失败，请手动输入验证码并完成确认后再提交。`
          : '验证码、短信验证和服务须知确认请手动完成，检查后再提交。';

    if (captchaResult?.status === 'filled' && ctx.isCurrentRun()) {
      ctx.showStatus(`已自动识别${captchaLabel}：${captchaResult.text}，请核对后继续。`, missing.length ? 'warning' : 'ready');
    }

    return {
      success: true,
      bankName: bank.label,
      filled,
      missing,
      ...result,
      captchaStatus: captchaResult?.status || 'skipped',
      captchaText: captchaResult?.text || '',
      captchaLabel,
      stepStatus,
      reminder: captchaReminder
    };
  }

  JNB.genericForm = {
    fillAppointment,
    fillImmediateField,
    chooseControlValue,
    chooseBranch
  };
})(globalThis.JNB = globalThis.JNB || {});
