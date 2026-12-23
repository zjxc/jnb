(function (JNB) {
  function get(keys) {
    return new Promise(resolve => chrome.storage.local.get(keys, resolve));
  }

  function set(values) {
    return new Promise(resolve => chrome.storage.local.set(values, resolve));
  }

  function remove(keys) {
    return new Promise(resolve => chrome.storage.local.remove(keys, resolve));
  }

  function normalizeProfile(profile, index = 0) {
    const rawBranches = profile && profile.branches && typeof profile.branches === 'object'
      ? profile.branches
      : {};
    const branches = {};

    for (const bank of JNB.listBanks()) {
      branches[bank.key] = String(rawBranches[bank.key] || '').trim();
    }
    for (const [key, value] of Object.entries(rawBranches)) {
      if (!(key in branches) && typeof value === 'string') {
        branches[key] = value.trim();
      }
    }

    return {
      id: String(profile?.id || `profile-${Date.now()}-${index}`),
      userName: String(profile?.userName || '').trim(),
      idCard: String(profile?.idCard || '').trim().toUpperCase(),
      phone: String(profile?.phone || '').trim(),
      district: String(profile?.district || '').trim(),
      appointmentQuantity: Number(profile?.appointmentQuantity) || 10,
      appointmentDate: String(profile?.appointmentDate || '').trim(),
      branches,
      legacyBranch: String(profile?.legacyBranch || profile?.appointmentBranch || '').trim()
    };
  }

  JNB.storage = {
    get,
    set,
    remove,
    normalizeProfile
  };
})(globalThis.JNB = globalThis.JNB || {});
