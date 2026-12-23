(function (JNB) {
  const bankOrder = [];
  const banks = Object.create(null);
  const forms = Object.create(null);

  function registerBank(config) {
    if (!config || !config.key) {
      throw new Error('Bank config requires a non-empty key.');
    }
    const key = String(config.key).trim();
    if (!banks[key]) bankOrder.push(key);

    const normalized = {
      key,
      label: String(config.label || key),
      hosts: Array.isArray(config.hosts) ? [...config.hosts] : [],
      links: Array.isArray(config.links) ? config.links.map(link => ({ ...link })) : [],
      region: {
        province: '江苏省',
        city: '南通市',
        ...(config.region || {})
      },
      selectors: { ...(config.selectors || {}) },
      branches: Array.isArray(config.branches) ? config.branches.map(branch => ({ ...branch })) : []
    };

    banks[key] = normalized;
    return normalized;
  }

  function registerBankForm(key, adapter) {
    const bankKey = String(key || '').trim();
    if (!bankKey || !adapter || typeof adapter.fill !== 'function') {
      throw new Error(`Invalid bank form adapter for "${bankKey}".`);
    }
    forms[bankKey] = adapter;
    return adapter;
  }

  function getBank(key) {
    return banks[key] || null;
  }

  function getBankForm(key) {
    return forms[key] || null;
  }

  function listBanks() {
    return bankOrder.map(key => banks[key]);
  }

  function detectBankByHost(hostname) {
    if (!hostname) return null;
    return listBanks().find(bank => bank.hosts.includes(hostname)) || null;
  }

  function findConfiguredBranch(bankKey, branchName) {
    const bank = getBank(bankKey);
    const target = String(branchName || '').trim();
    if (!bank || !target) return null;
    return bank.branches.find(branch => branch.name === target) || null;
  }

  JNB.registerBank = registerBank;
  JNB.registerBankForm = registerBankForm;
  JNB.getBank = getBank;
  JNB.getBankForm = getBankForm;
  JNB.listBanks = listBanks;
  JNB.detectBankByHost = detectBankByHost;
  JNB.findConfiguredBranch = findConfiguredBranch;
})(globalThis.JNB = globalThis.JNB || {});
