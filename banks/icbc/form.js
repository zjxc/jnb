(function (JNB) {
  JNB.registerBankForm('icbc', {
    fill(profile, ctx) {
      return JNB.genericForm.fillAppointment(profile, ctx);
    }
  });
})(globalThis.JNB = globalThis.JNB || {});
