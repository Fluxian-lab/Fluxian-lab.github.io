// Each experiment keeps a permanent link. The classroom interfaces use Chinese throughout.
export const labs = [
  {
    id: 'distillation',
    href: '/labs/distillation/',
    tag: 'MASS TRANSFER',
    zh: {
      title: '浮阀精馏塔',
      description: '负荷降到 95% 时，精馏段和提馏段哪一段更容易漏液？',
    },
    en: {
      title: 'Valve tray distillation',
      description: 'Which section is more prone to weeping at 95% load?',
    },
    keywords: '三维 浮阀塔 苯 甲苯 水力学 McCabe–Thiele 回流比 物料衡算 三档负荷',
  },
  {
    id: 'heat-exchanger',
    href: '/labs/heat-exchanger/',
    tag: 'HEAT TRANSFER',
    zh: { title: '列管换热器', description: '壳程流量不变时，缩小折流板间距会怎样影响压降？' },
    en: {
      title: 'Shell and tube exchanger',
      description: 'How do closer baffles affect shell-side pressure drop?',
    },
    keywords: '管壳式 传热 换热面积 设计选型 布管 核算 LMTD NTU',
  },
  {
    id: 'unit-operations',
    href: '/labs/unit-operations/',
    tag: 'FLUID MECHANICS',
    zh: {
      title: '单元操作实验',
      description: '关小离心泵的出口阀，工作点会沿着泵特性曲线移向哪里？',
    },
    en: {
      title: 'Unit operations',
      description: 'How does throttling the outlet shift the operating point?',
    },
    keywords: '离心泵 特性曲线 工作点调节 串并联 泵效 雷诺数 Reynolds 管路阻力 恒压过滤 pump',
  },
] as const;
