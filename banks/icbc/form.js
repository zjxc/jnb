(function (JNB) {
  function fillIcbcCaptcha(ctx) {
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
        labelPattern: /图形验证码|图片验证码|附加码|验证码/i
      }),
      findImage: input => JNB.ocr.findCaptchaImageNear(input, {
        selectors: bank.selectors?.captchaImage || [],
        containerSelectors: ['.el-form-item', '.form-item', '.form-row', 'tr']
      })
    });
  }

  JNB.registerBankForm('icbc', {
    fill(profile, ctx) {
      return JNB.genericForm.fillAppointment(profile, ctx, {
        fillCaptcha: ({ ctx: formCtx }) => fillIcbcCaptcha(formCtx)
      });
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
