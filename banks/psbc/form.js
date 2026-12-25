(function (JNB) {
  function isPsbcCustomSelect(control) {
    return control.matches(
      '.e-select-province, .e-select-city, .e-select-country, .e-select-branch, .e-select-edate'
    ) || Boolean(control.closest('.e-select-show'));
  }

  function fillPsbcCaptcha(ctx) {
    if (!JNB.ocr) return Promise.resolve({ status: 'skipped', text: '', label: '图形验证码' });
    const bank = ctx.bank;
    return JNB.ocr.fillCaptcha({
      ctx,
      label: '图形验证码',
      charsetRange: 6,
      minLength: 4,
      maxLength: 6,
      findInput: () => JNB.ocr.findCaptchaInput({
        selectors: bank.selectors?.captchaInput || [],
        labelPattern: /图形验证码|图片验证码|验证码/i
      }),
      findImage: input => JNB.ocr.findCaptchaImageNear(input, {
        selectors: bank.selectors?.captchaImage || [],
        containerSelectors: ['.form-item', '.form-group', '.form-row', 'tr', 'li', 'div']
      })
    });
  }

  JNB.registerBankForm('psbc', {
    fill(profile, ctx) {
      return JNB.genericForm.fillAppointment(profile, ctx, {
        isCustomSelectControl: isPsbcCustomSelect,
        optionQuery: {
          extraMenuSelectors: ['.e-select-list'],
          extraOptionSelectors: ['.e-select-list-item']
        },
        fillCaptcha: ({ ctx: formCtx }) => fillPsbcCaptcha(formCtx)
      });
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
