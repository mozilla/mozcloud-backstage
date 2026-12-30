import { screen } from '@testing-library/react';
import { renderInTestApp } from '@backstage/test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { MozillaMetadataCard } from './MozillaMetadataCard';

const TENANT_URL =
  'https://github.com/mozilla/global-platform-admin/blob/main/tenants/merino.yaml';

const system = (annotations?: Record<string, string>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: { name: 'merino', annotations },
  spec: { owner: 'group:workgroups/merino' },
});

const renderCard = (entity: Entity) =>
  renderInTestApp(
    <EntityProvider entity={entity}>
      <MozillaMetadataCard />
    </EntityProvider>,
  );

it('names the tenant and links to its YAML', async () => {
  await renderCard(system());
  expect(screen.getByText('MozCloud tenant')).toBeInTheDocument();
  expect(screen.getByText('merino').closest('a')).toHaveAttribute(
    'href',
    TENANT_URL,
  );
});

// Owner overlays can override `backstage.io/source-location`, so the link
// must not depend on it.
it('links to the tenant YAML even when an overlay repoints source-location', async () => {
  await renderCard(
    system({
      'backstage.io/source-location':
        'url:https://github.com/mozilla/webservices-infra/tree/main/merino/',
    }),
  );
  expect(screen.getByText('merino').closest('a')).toHaveAttribute(
    'href',
    TENANT_URL,
  );
});

// An overlay can add its own System; mergeOverlay stamps it with the tenant's
// app_code in `spec.system`.
it('names the owning tenant for a System an overlay added', async () => {
  await renderCard({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'System',
    metadata: { name: 'internal-tools' },
    spec: { owner: 'group:workgroups/merino', system: 'merino' },
  });
  expect(screen.getByText('merino').closest('a')).toHaveAttribute(
    'href',
    TENANT_URL,
  );
});

it('lists the tenant row first', async () => {
  await renderCard(system({ 'mozilla.org/function': 'webservices' }));
  const tenant = screen.getByText('MozCloud tenant');
  const fn = screen.getByText('Function');
  expect(
    tenant.compareDocumentPosition(fn) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
