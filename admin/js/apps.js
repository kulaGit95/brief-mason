// The three apps and their menus: [address, label, icon]. CRM is split into
// sub-apps, named third in each group. A group without one is shared by all.
export const APPS = {
  crm: {
    name: 'CRM',
    subs: [['sales', 'Sales', 'target'], ['customers', 'Customers', 'handshake'], ['rfps', 'RFPs', 'document']],
    groups: [
      ['Sales', [['dashboard', 'Dashboard', 'dashboard'], ['companies', 'Companies', 'building'], ['people', 'People', 'people'], ['opportunities', 'Opportunities', 'target'], ['tasks', 'Tasks', 'check'], ['lists', 'Lists', 'list'], ['campaigns', 'Campaigns', 'megaphone']], 'sales'],
      ['Customers', [['customers', 'Customers', 'handshake']], 'customers'],
      ['RFPs', [['rfps', 'RFPs', 'document']], 'rfps'],
      ['CRM Settings', [['setup', 'Stages and dropdowns', 'options'], ['settings', 'Connections', 'settings']]],
    ],
  },
  analytics: { name: 'UTM & Analytics', groups: [['Reports', [['overview', 'Overview', 'chart'], ['campaigns', 'Campaigns', 'megaphone'], ['sources', 'Sources', 'link'], ['funnels', 'Funnels', 'funnel']]]] },
  settings: { name: 'Settings', groups: [['Platform', [['platform', 'Platform settings', 'settings']]]] },
};
