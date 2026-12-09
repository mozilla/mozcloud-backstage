import {
  EscalationPolicy,
  OnCallEntry,
  PagerDutyService,
  toOnCallLevels,
} from './onCall';

const service = (
  policyId = 'PPOLICY1',
): PagerDutyService['service'] & Record<string, unknown> =>
  ({
    id: 'PSERVICE',
    name: 'Merino',
    html_url: 'https://mozilla.pagerduty.com/service-directory/PSERVICE',
    escalation_policy: { id: policyId, type: 'escalation_policy_reference' },
  } as never);

const policy = (
  rules: EscalationPolicy['escalation_policy']['escalation_rules'],
): EscalationPolicy['escalation_policy'] => ({
  id: 'PPOLICY1',
  name: 'MozCloud Engineering Escalation',
  html_url: 'https://mozilla.pagerduty.com/escalation_policies/PPOLICY1',
  escalation_rules: rules,
});

const scheduleRule = (
  delay: number,
  summary: string,
): EscalationPolicy['escalation_policy']['escalation_rules'][number] => ({
  id: `RULE-${summary}`,
  escalation_delay_in_minutes: delay,
  targets: [{ id: `PSCHED-${summary}`, type: 'schedule_reference', summary }],
});

const onCall = (level: number, userId: string, name: string): OnCallEntry => ({
  escalation_level: level,
  user: {
    id: userId,
    summary: name,
    html_url: `https://mozilla.pagerduty.com/users/${userId}`,
  },
});

describe('toOnCallLevels', () => {
  it('builds one level per escalation rule, in order, with delay and target labels', () => {
    const result = toOnCallLevels(
      policy([
        scheduleRule(15, 'Primary On-Call'),
        scheduleRule(20, 'Secondary On-Call'),
      ]),
      [onCall(2, 'PUSER2', 'Bea'), onCall(1, 'PUSER1', 'Ada')],
    );

    expect(result.policy).toEqual({
      id: 'PPOLICY1',
      name: 'MozCloud Engineering Escalation',
      htmlUrl: 'https://mozilla.pagerduty.com/escalation_policies/PPOLICY1',
    });
    expect(result.levels).toEqual([
      {
        level: 1,
        label: 'Primary On-Call',
        delayMinutes: 15,
        people: [
          {
            id: 'PUSER1',
            name: 'Ada',
            htmlUrl: 'https://mozilla.pagerduty.com/users/PUSER1',
          },
        ],
      },
      {
        level: 2,
        label: 'Secondary On-Call',
        delayMinutes: 20,
        people: [
          {
            id: 'PUSER2',
            name: 'Bea',
            htmlUrl: 'https://mozilla.pagerduty.com/users/PUSER2',
          },
        ],
      },
    ]);
  });

  it('keeps a level that has nobody on call, with an empty people list', () => {
    // `/oncalls` only returns entries for levels that currently have someone
    // on call, so the rules are what define the set of levels.
    const result = toOnCallLevels(
      policy([
        scheduleRule(15, 'Primary On-Call'),
        scheduleRule(15, 'Manager On-Call'),
      ]),
      [onCall(1, 'PUSER1', 'Ada')],
    );

    expect(result.levels.map(l => l.level)).toEqual([1, 2]);
    expect(result.levels[1].people).toEqual([]);
  });

  it('keeps every person when a level has more than one', () => {
    const result = toOnCallLevels(policy([scheduleRule(15, 'Primary')]), [
      onCall(1, 'PUSER1', 'Ada'),
      onCall(1, 'PUSER2', 'Bea'),
    ]);

    expect(result.levels[0].people.map(p => p.name)).toEqual(['Ada', 'Bea']);
  });

  it('deduplicates people by PagerDuty user ID within a level', () => {
    // Two schedules on one rule can put the same person on call twice.
    const result = toOnCallLevels(policy([scheduleRule(15, 'Primary')]), [
      onCall(1, 'PUSER1', 'Ada'),
      onCall(1, 'PUSER1', 'Ada'),
    ]);

    expect(result.levels[0].people).toHaveLength(1);
  });

  it('joins several targets on one rule into a single label', () => {
    const result = toOnCallLevels(
      policy([
        {
          id: 'RULE-1',
          escalation_delay_in_minutes: 15,
          targets: [
            { id: 'PSCHED', type: 'schedule_reference', summary: 'Primary' },
            { id: 'PUSERX', type: 'user_reference', summary: 'Cy' },
          ],
        },
      ]),
      [],
    );

    expect(result.levels[0].label).toBe('Primary, Cy');
  });

  it('falls back to no label when a rule has no targets', () => {
    const result = toOnCallLevels(
      policy([{ id: 'RULE-1', escalation_delay_in_minutes: 15, targets: [] }]),
      [],
    );

    expect(result.levels[0].label).toBeUndefined();
  });

  it('ignores on-call entries whose level has no matching rule', () => {
    const result = toOnCallLevels(policy([scheduleRule(15, 'Primary')]), [
      onCall(1, 'PUSER1', 'Ada'),
      onCall(7, 'PUSER7', 'Zed'),
    ]);

    expect(result.levels).toHaveLength(1);
    expect(result.levels[0].people.map(p => p.name)).toEqual(['Ada']);
  });

  it('skips on-call entries that carry no user', () => {
    const result = toOnCallLevels(policy([scheduleRule(15, 'Primary')]), [
      { escalation_level: 1 } as OnCallEntry,
      onCall(1, 'PUSER1', 'Ada'),
    ]);

    expect(result.levels[0].people.map(p => p.name)).toEqual(['Ada']);
  });

  it('returns no levels when the policy has no rules', () => {
    const result = toOnCallLevels(policy([]), []);

    expect(result.levels).toEqual([]);
  });

  it('exposes the service escalation policy id for the caller to fetch', () => {
    expect(service('PWIF5UL').escalation_policy.id).toBe('PWIF5UL');
  });
});
