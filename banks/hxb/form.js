(function (JNB) {
  JNB.registerBankForm('hxb', {
    fill(profile, ctx) {
      return JNB.genericForm.fillAppointment(profile, ctx);
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
