import {
  catalogReactTenantMessages,
  catalogTenantMessages,
} from './tenantLabels';

describe('tenant labels', () => {
  it('labels System as System (Tenant) in the catalog', () => {
    expect(catalogTenantMessages.messages).toEqual({
      'aboutCard.systemField.label': 'System (Tenant)',
      'entityLabels.systemLabel': 'System (Tenant)',
      'hasSystemsCard.title': 'Has systems (tenants)',
      'hasSystemsCard.emptyMessage':
        'No system (tenant) is part of this domain.',
      'hasComponentsCard.emptyMessage':
        'No component is part of this system (tenant).',
      'hasResourcesCard.emptyMessage':
        'No resource is part of this system (tenant).',
    });
  });

  it('labels the System table column', () => {
    expect(catalogReactTenantMessages.messages).toEqual({
      'entityTableColumnTitle.system': 'System (Tenant)',
    });
  });

  it('targets the catalog refs', () => {
    expect(catalogTenantMessages.id).toBe('catalog');
    expect(catalogReactTenantMessages.id).toBe('catalog-react');
  });
});
