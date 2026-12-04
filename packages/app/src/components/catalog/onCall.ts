/**
 * Reading the current on-call people for a PagerDuty service.
 *
 * Shapes follow the documented PagerDuty REST v2 responses:
 * - https://docs.pagerduty.com/developer/api/reference/rest/services/get-service
 * - https://docs.pagerduty.com/developer/api/reference/rest/escalation-policies/get-escalation-policy
 * - https://docs.pagerduty.com/developer/api/reference/rest/on-calls/list-on-calls
 *
 * Only the fields this card uses are typed; PagerDuty returns a good deal more.
 */

/** `GET /services/{id}` */
export interface PagerDutyService {
  service: {
    id: string;
    name: string;
    html_url: string;
    escalation_policy: { id: string; type: string; summary?: string };
  };
}

interface EscalationTarget {
  id: string;
  type: string;
  summary?: string;
}

/** `GET /escalation_policies/{id}` */
export interface EscalationPolicy {
  escalation_policy: {
    id: string;
    name: string;
    html_url: string;
    escalation_rules: Array<{
      id: string;
      /**
       * Minutes an unacknowledged incident waits at this rule before it
       * escalates away from it, so level 1 pages immediately.
       */
      escalation_delay_in_minutes: number;
      targets: EscalationTarget[];
    }>;
  };
}

/** One entry of `GET /oncalls`. */
export interface OnCallEntry {
  escalation_level?: number;
  user?: { id: string; summary?: string; html_url?: string };
}

/** `GET /oncalls` */
export interface OnCallsResponse {
  oncalls: OnCallEntry[];
  more?: boolean;
  offset?: number;
  limit?: number;
}

export interface OnCallPerson {
  id: string;
  name: string;
  htmlUrl?: string;
}

export interface OnCallLevel {
  level: number;
  /** The rule's target names, joined. PagerDuty has no notion of "Primary". */
  label?: string;
  delayMinutes: number;
  people: OnCallPerson[];
}

export interface OnCall {
  policy: { id: string; name: string; htmlUrl: string };
  levels: OnCallLevel[];
  /** True when paging stopped before PagerDuty ran out of on-call entries. */
  truncated?: boolean;
}

/**
 * Joins a policy's escalation rules to the people currently on call.
 *
 * The levels come from the rules, not from `/oncalls`: `/oncalls` returns
 * entries only for levels that have someone on call right now, and carries no
 * delay, so a level with an empty rotation would otherwise vanish.
 */
export function toOnCallLevels(
  policy: EscalationPolicy['escalation_policy'],
  oncalls: OnCallEntry[],
  truncated?: boolean,
): OnCall {
  const byLevel = new Map<number, OnCallPerson[]>();
  const seen = new Map<number, Set<string>>();

  for (const entry of oncalls) {
    const level = entry.escalation_level;
    const user = entry.user;
    if (level === undefined || !user?.id) continue;

    // The same person can be on call at one level through two schedules.
    const ids = seen.get(level) ?? new Set<string>();
    if (ids.has(user.id)) continue;
    ids.add(user.id);
    seen.set(level, ids);

    const people = byLevel.get(level) ?? [];
    people.push({
      id: user.id,
      name: user.summary ?? user.id,
      htmlUrl: user.html_url,
    });
    byLevel.set(level, people);
  }

  const levels = policy.escalation_rules.map((rule, index) => {
    const level = index + 1;
    const label = rule.targets
      .map(t => t.summary)
      .filter(Boolean)
      .join(', ');
    return {
      level,
      label: label || undefined,
      delayMinutes: rule.escalation_delay_in_minutes,
      people: byLevel.get(level) ?? [],
    };
  });

  return {
    policy: {
      id: policy.id,
      name: policy.name,
      htmlUrl: policy.html_url,
    },
    levels,
    ...(truncated ? { truncated } : {}),
  };
}
