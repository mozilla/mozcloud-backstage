import { ReactNode } from 'react';
import { InfoCard, Link, Progress } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  entityRouteRef,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { Grid, Typography, makeStyles } from '@material-ui/core';
import useAsync from 'react-use/lib/useAsync';
import { readIncidentFields } from './incidentResponse';
import { OnCallSection } from './OnCallSection';

const useStyles = makeStyles(theme => ({
  label: {
    color: theme.palette.text.secondary,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: theme.spacing(0.5),
  },
  stackedLink: {
    display: 'block',
    fontSize: 13,
  },
}));

const Field = ({
  label,
  xs = 6,
  children,
}: {
  label: string;
  xs?: 6 | 12;
  children?: ReactNode;
}) => {
  const classes = useStyles();
  return (
    <Grid item xs={xs}>
      <Typography className={classes.label}>{label}</Typography>
      {children ?? <Typography variant="body2">N/A</Typography>}
    </Grid>
  );
};

/**
 * Who to reach and where, for a System: the owner Group with its sponsor and
 * managers, the escalation Slack channel and the PagerDuty service. The URL
 * fields (runbook, Confluence, issue tracker) stay on the Links card.
 */
export const IncidentResponseCard = () => {
  const classes = useStyles();
  const { entity } = useEntity();
  const catalogApi = useApi(catalogApiRef);
  const entityRoute = useRouteRef(entityRouteRef);
  const ownerRef = entity.spec?.owner;

  // A missing owner or a failed lookup leaves `owner` undefined, so the owner
  // rows show N/A while the System's own fields still render.
  //
  // The result is tagged with the ref it was fetched for. On navigation between
  // Systems, `useAsync` keeps its previous value for the first commit — before
  // its effect sets `loading` — and React commits that render, so without the
  // tag the previous System's owner, sponsor and managers can be painted on the
  // new System's card.
  //
  // A failed lookup resolves rather than rejecting, so that it carries the tag
  // too. `useAsync` holds a rejection in `error`, which has no ref on it: a
  // stale `error` would otherwise read as this System's answer and settle the
  // rows to N/A for that same first commit. Both outcomes are now tagged, so
  // the ref comparison alone decides whether the result belongs to this System.
  const { value: result, loading } = useAsync(async () => {
    if (typeof ownerRef !== 'string') return { ownerRef, entity: undefined };
    try {
      return { ownerRef, entity: await catalogApi.getEntityByRef(ownerRef) };
    } catch {
      return { ownerRef, entity: undefined };
    }
  }, [catalogApi, ownerRef]);

  const ownerLoading = loading || result?.ownerRef !== ownerRef;
  const owner = ownerLoading ? undefined : result?.entity;

  // No early return while the owner loads: that would delay mounting the
  // on-call section, serializing the PagerDuty request behind a catalog
  // lookup it does not depend on. The owner-derived rows show their own
  // progress instead, so each part of the card appears as soon as it can.
  const { sponsor, managers, slackUrl, pagerDutyUrl } = readIncidentFields(
    entity,
    owner,
  );
  const pagerDutyServiceId =
    entity.metadata.annotations?.['pagerduty.com/service-id'];

  // Built here rather than inline so the Field's child stays a single value:
  // "no managers" must be undefined for the Field to fall back to N/A.
  const managerLinks =
    managers.length > 0
      ? managers.map(m => (
          <Link key={m} to={`mailto:${m}`} className={classes.stackedLink}>
            {m}
          </Link>
        ))
      : undefined;

  return (
    <InfoCard title="Incident response">
      <Grid container spacing={2}>
        <Field label="Owner">
          {ownerLoading ? (
            <Progress />
          ) : (
            owner && (
              <Link
                to={entityRoute({
                  // kind/namespace lowercased to match catalog ref canonicalization
                  // (as @backstage/plugin-catalog-react's entityRouteParams does).
                  kind: owner.kind.toLocaleLowerCase('en-US'),
                  namespace: (
                    owner.metadata.namespace ?? 'default'
                  ).toLocaleLowerCase('en-US'),
                  name: owner.metadata.name,
                })}
              >
                {owner.metadata.name}
              </Link>
            )
          )}
        </Field>
        <Field label="Sponsor">
          {ownerLoading ? (
            <Progress />
          ) : (
            sponsor && <Link to={`mailto:${sponsor}`}>{sponsor}</Link>
          )}
        </Field>
        <Field label="Managers" xs={12}>
          {ownerLoading ? <Progress /> : managerLinks}
        </Field>
        <Field label="Notification channel">
          {slackUrl && <Link to={slackUrl}>Open in Slack</Link>}
        </Field>
        <Field label="PagerDuty service">
          {pagerDutyUrl && <Link to={pagerDutyUrl}>Open in PagerDuty</Link>}
        </Field>
        {pagerDutyServiceId && (
          <Field label="On call now" xs={12}>
            <OnCallSection serviceId={pagerDutyServiceId} />
          </Field>
        )}
      </Grid>
    </InfoCard>
  );
};
