import { screen } from '@testing-library/react';
import { renderInTestApp } from '@backstage/test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { EnvironmentsCard } from './EnvironmentsCard';

const ARGO =
  'https://webservices.argocd.global.mozgcp.net/applications/argocd-webservices';
const VALUES =
  'https://github.com/mozilla/webservices-infra/blob/main/merino/k8s/merino';

const service = (deployments?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'merino',
    annotations: deployments
      ? { 'mozilla.org/deployments': deployments }
      : undefined,
  },
  spec: { type: 'service', owner: 'group:workgroups/merino' },
});

const renderCard = (entity: Entity) =>
  renderInTestApp(
    <EntityProvider entity={entity}>
      <EnvironmentsCard />
    </EntityProvider>,
  );

it('lists each environment with its ArgoCD apps and values file', async () => {
  await renderCard(
    service(
      JSON.stringify([
        {
          realm: 'prod',
          environment: 'prod',
          valuesUrl: `${VALUES}/values-prod.yaml`,
          regions: [
            {
              region: 'us-west1',
              argocdUrl: `${ARGO}/merino-prod-us-west1-merino`,
            },
            {
              region: 'europe-west1',
              argocdUrl: `${ARGO}/merino-prod-europe-west1-merino`,
            },
          ],
        },
        {
          realm: 'nonprod',
          environment: 'stage',
          valuesUrl: `${VALUES}/values-stage.yaml`,
          regions: [
            {
              region: 'us-west1',
              argocdUrl: `${ARGO}/merino-stage-us-west1-merino`,
            },
          ],
        },
      ]),
    ),
  );

  expect(screen.getByText('Environments')).toBeInTheDocument();
  expect(screen.getByText('nonprod')).toBeInTheDocument();
  expect(screen.getByText('europe-west1').closest('a')).toHaveAttribute(
    'href',
    `${ARGO}/merino-prod-europe-west1-merino`,
  );
  expect(screen.getAllByText('us-west1')).toHaveLength(2);
  expect(screen.getByText('values-stage.yaml').closest('a')).toHaveAttribute(
    'href',
    `${VALUES}/values-stage.yaml`,
  );
});

it('renders nothing without the annotation', async () => {
  await renderCard(service());
  expect(screen.queryByText('Environments')).not.toBeInTheDocument();
});

it.each(['[null]', '[{}]', '[{"regions":{}}]', '{}'])(
  'renders nothing for malformed entries: %s',
  async raw => {
    await renderCard(service(raw));
    expect(screen.queryByText('Environments')).not.toBeInTheDocument();
  },
);

it('renders nothing when the annotation is not valid JSON', async () => {
  await renderCard(service('not json'));
  expect(screen.queryByText('Environments')).not.toBeInTheDocument();
});
