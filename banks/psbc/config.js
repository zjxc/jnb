/*
 * 邮储银行（南通）配置与网点目录。
 * 拿到当年度公告附件后，只需更新这里的 branches 数组或页面选择器。
 */
(function (JNB) {
  JNB.registerBank({
    key: 'psbc',
    label: '邮储银行',
    hosts: ['pbank.psbc.com'],
    links: [
      {
        label: '邮储银行',
        url: 'https://pbank.psbc.com/perbank/commemorativeCoinMake.gate'
      }
    ],
    region: {
      province: '江苏省',
      city: '南通市'
    },
    selectors: {
      name: ['#name'],
      idCard: ['#idNo'],
      phone: ['#phone'],
      province: ['.e-select-province'],
      city: ['.e-select-city'],
      district: ['.e-select-country'],
      branch: ['#branchSelect .e-select-branch'],
      quantity: ['#num'],
      date: ['#edateSelect .e-select-edate'],
      captchaInput: [
        '#picCode',
        '#imgCode',
        '#verifyCode',
        '#captcha',
        'input[placeholder*="图形验证码"]'
      ],
      captchaImage: [
        '#picCodeImg',
        '#imgCodeImg',
        '#verifyCodeImg',
        '#captchaImg',
        'img[src*="captcha" i]',
        'img[src*="code" i]',
        'img[src*="verify" i]'
      ]
    },
    branches: [
      { district: '崇川区', name: '南通市姚港路支行' },
      { district: '崇川区', name: '南通市人民西路支行' },
      { district: '南通经济技术开发区', name: '南通市开发区支行' },
      { district: '通州区', name: '南通市通州区支行' },
      { district: '通州区', name: '南通市建设路支行' },
      { district: '海门区', name: '南通市海门区支行' },
      { district: '海门区', name: '南通市城南支行' },
      { district: '海安市', name: '海安市宁海路支行' },
      { district: '海安市', name: '海安市墩头支行' },
      { district: '如皋市', name: '如皋市钟楼支行' },
      { district: '如皋市', name: '如皋市支行' },
      { district: '如东县', name: '如东县支行' },
      { district: '如东县', name: '如东县马塘镇支行' },
      { district: '启东市', name: '启东市紫薇支行' },
      { district: '启东市', name: '启东市吕四镇支行' }
    ]
  });
})(globalThis.JNB = globalThis.JNB || {});
