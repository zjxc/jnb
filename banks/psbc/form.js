(function (JNB) {
  function isPsbcCustomSelect(control) {
    return control.matches(
      '.e-select-province, .e-select-city, .e-select-country, .e-select-branch, .e-select-edate'
    ) || Boolean(control.closest('.e-select-show'));
  }

  JNB.registerBankForm('psbc', {
    fill(profile, ctx) {
      return JNB.genericForm.fillAppointment(profile, ctx, {
        isCustomSelectControl: isPsbcCustomSelect,
        optionQuery: {
          extraMenuSelectors: ['.e-select-list'],
          extraOptionSelectors: ['.e-select-list-item']
        }
      });
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
