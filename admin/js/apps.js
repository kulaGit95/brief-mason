// The three apps and their sidebar menus: [address, label, icon].
export const APPS = {
  crm: { name: 'CRM', groups: [
    ['Workspace', [['dashboard', 'Dashboard', 'dashboard'], ['companies', 'Companies', 'building'], ['people', 'People', 'people'], ['opportunities', 'Opportunities', 'target'], ['customers', 'Customers', 'handshake'], ['rfps', 'RFPs', 'document'], ['tasks', 'Tasks', 'check'], ['notes', 'Notes', 'note']]],
    ['Campaigns', [['campaigns', 'Campaigns', 'megaphone'], ['lists', 'Lists', 'list']]],
  ] },
  analytics: { name: 'UTM & Analytics', groups: [['Reports', [['overview', 'Overview', 'chart'], ['campaigns', 'Campaigns', 'megaphone'], ['sources', 'Sources', 'link'], ['funnels', 'Funnels', 'funnel']]]] },
  settings: { name: 'Settings', groups: [['Workspace', [['integrations', 'Integrations', 'plug'], ['api-keys', 'API Keys', 'key']]]] },
};
