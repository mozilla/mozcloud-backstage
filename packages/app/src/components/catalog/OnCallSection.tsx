import { useEffect, useState } from 'react';
import { Link, Progress } from '@backstage/core-components';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { Typography, makeStyles } from '@material-ui/core';
import { fetchOnCall } from './fetchOnCall';
import { OnCall } from './onCall';

/** A hanging PagerDuty request must never leave the row spinning. */
const TIMEOUT_MS = 5000;

const useStyles = makeStyles(theme => ({
  level: {
    display: 'flex',
    gap: theme.spacing(1),
    alignItems: 'baseline',
    fontSize: 13,
    marginBottom: theme.spacing(0.5),
  },
  levelName: {
    color: theme.palette.text.secondary,
    whiteSpace: 'nowrap',
  },
  delay: {
    color: theme.palette.text.secondary,
    fontSize: 12,
  },
  empty: {
    fontStyle: 'italic',
    color: theme.palette.text.secondary,
  },
}));

/**
 * Current on-call people for the System's PagerDuty service, one row per
 * escalation level.
 *
 * Mounted alongside the Incident response card's other rows but holding its
 * own async state, so a slow or failing PagerDuty call never delays them. Any
 * failure — no token, unknown service, rate limit, timeout — renders nothing,
 * leaving the card's existing "Open in PagerDuty" link as the fallback.
 */
export const OnCallSection = ({ serviceId }: { serviceId: string }) => {
  const classes = useStyles();
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  // The service id is held *with* the result. Clearing it in the effect would
  // be a render too late: on a service-id change React renders once with the
  // old state before the effect runs, which would paint the previous System's
  // on-call rows on the new System's card.
  const [state, setState] = useState<{
    serviceId: string;
    loading: boolean;
    onCall?: OnCall;
  }>({ serviceId, loading: true });

  useEffect(() => {
    // `current` additionally guards against a response for a previous entity
    // landing after the user has navigated away.
    let current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    setState({ serviceId, loading: true });

    fetchOnCall({ discoveryApi, fetchApi }, serviceId, controller.signal)
      .then(onCall => {
        if (current) setState({ serviceId, loading: false, onCall });
      })
      .catch(() => {
        // Deliberately silent: the service link is the fallback.
        if (current) setState({ serviceId, loading: false });
      })
      .finally(() => clearTimeout(timer));

    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [discoveryApi, fetchApi, serviceId]);

  // State belonging to a previous service id reads as "still loading" rather
  // than as this service's answer.
  if (state.serviceId !== serviceId || state.loading) return <Progress />;
  if (!state.onCall || state.onCall.levels.length === 0) return null;

  const onCall = state.onCall;

  return (
    <>
      {onCall.levels.map(level => (
        <div key={level.level} className={classes.level}>
          <Typography variant="body2" className={classes.levelName}>
            Level {level.level}
            {level.label ? ` — ${level.label}` : ''}:
          </Typography>
          {level.people.length > 0 ? (
            <Typography variant="body2">
              {level.people.map((person, index) => (
                <span key={person.id}>
                  {index > 0 && ', '}
                  {person.htmlUrl ? (
                    <Link to={person.htmlUrl}>{person.name}</Link>
                  ) : (
                    person.name
                  )}
                </span>
              ))}
            </Typography>
          ) : (
            <Typography variant="body2" className={classes.empty}>
              No one on call
            </Typography>
          )}
          <Typography component="span" className={classes.delay}>
            escalates after {level.delayMinutes}m
          </Typography>
        </div>
      ))}
      {onCall.truncated && (
        <Typography variant="body2" className={classes.empty}>
          Showing the first results only
        </Typography>
      )}
    </>
  );
};
