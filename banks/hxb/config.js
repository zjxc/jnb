/*
 * 华夏银行（南通）配置与网点目录。
 * 拿到当年度公告附件后，只需更新这里的 branches 数组或页面选择器。
 */
(function (JNB) {
  JNB.registerBank({
    key: 'hxb',
    label: '华夏银行',
    hosts: ['jnb.hxb.com.cn', 'mcm.hxb.com.cn'],
    links: [
      {
        label: '华夏银行',
        url: 'https://jnb.hxb.com.cn/zjyw/p/index.html?publish_channel_id=006#/'
      }
    ],
    region: {
      province: '江苏省',
      city: '南通市'
    },
    selectors: {
      captchaInput: [
        '#picCode',
        '#imgCode',
        '#verifyCode',
        '#captcha',
        'input[placeholder*="图形验证码"]',
        'input[placeholder*="验证码"]'
      ],
      captchaImage: [
        '#picCodeImg',
        '#imgCodeImg',
        '#verifyCodeImg',
        '#captchaImg',
        'img[src*="captcha" i]',
        'img[src*="verify" i]',
        'img[src*="code" i]'
      ]
    },
    branches: [
      { district: '崇川区', name: '南通分行营业部' },
      { district: '海门区', name: '海门支行' },
      { district: '通州区', name: '通州支行' },
      { district: '如皋市', name: '南通如皋支行' }
    ]
  });
})(globalThis.JNB = globalThis.JNB || {});
