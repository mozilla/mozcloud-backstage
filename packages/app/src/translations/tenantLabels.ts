import { createTranslationMessages } from '@backstage/frontend-plugin-api';
import { catalogTranslationRef } from '@backstage/plugin-catalog/alpha';
import { catalogReactTranslationRef } from '@backstage/plugin-catalog-react/alpha';

/**
 * Each MozCloud tenant is a Backstage System. These overrides add "tenant"
 * next to "System" in the stock catalog labels so users can make the link.
 * The Kind picker shows the raw kind and is left as is.
 */
export const catalogTenantMessages = createTranslationMessages({
  ref: catalogTranslationRef,
  messages: {
    'aboutCard.systemField.label': 'System (Tenant)',
    'entityLabels.systemLabel': 'System (Tenant)',
    'hasSystemsCard.title': 'Has systems (tenants)',
    'hasSystemsCard.emptyMessage': 'No system (tenant) is part of this domain.',
    'hasComponentsCard.emptyMessage':
      'No component is part of this system (tenant).',
    'hasResourcesCard.emptyMessage':
      'No resource is part of this system (tenant).',
  },
});

export const catalogReactTenantMessages = createTranslationMessages({
  ref: catalogReactTranslationRef,
  messages: {
    'entityTableColumnTitle.system': 'System (Tenant)',
  },
});
