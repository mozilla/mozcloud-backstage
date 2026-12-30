import { useEntity } from '@backstage/plugin-catalog-react';
import { InfoCard, Link } from '@backstage/core-components';
import {
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  makeStyles,
} from '@material-ui/core';

const useStyles = makeStyles(theme => ({
  region: {
    display: 'block',
    fontFamily: 'monospace',
    fontSize: 13,
    marginBottom: theme.spacing(0.5),
  },
}));

/**
 * One entry of the `mozilla.org/deployments` annotation, written by the
 * mozcloud catalog provider's `chartToEntities` transform.
 */
interface ChartEnvironment {
  realm: string;
  environment: string;
  valuesUrl: string;
  regions: Array<{ region: string; argocdUrl: string }>;
}

function parseEnvironments(raw?: string): ChartEnvironment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const EnvironmentsCard = () => {
  const classes = useStyles();
  const { entity } = useEntity();
  const environments = parseEnvironments(
    entity.metadata.annotations?.['mozilla.org/deployments'],
  );
  if (environments.length === 0) return null;

  return (
    <InfoCard title="Environments">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Environment</TableCell>
            <TableCell>Realm</TableCell>
            <TableCell>ArgoCD</TableCell>
            <TableCell>Values</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {environments.map(({ realm, environment, valuesUrl, regions }) => (
            <TableRow key={`${realm} ${environment}`}>
              <TableCell>
                <Chip size="small" label={environment} />
              </TableCell>
              <TableCell>{realm}</TableCell>
              <TableCell>
                {regions.map(({ region, argocdUrl }) => (
                  <Link key={region} to={argocdUrl} className={classes.region}>
                    {region}
                  </Link>
                ))}
              </TableCell>
              <TableCell>
                <Link to={valuesUrl}>values-{environment}.yaml</Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InfoCard>
  );
};
