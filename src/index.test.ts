import {
  FeatureFlagClient,
  type FlagConfig,
  type FlagUser,
} from './index';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeClient(flags: Record<string, FlagConfig> = {}): FeatureFlagClient {
  return new FeatureFlagClient({ flags, envResolver: () => undefined });
}

const userA: FlagUser = { id: 'user-a', attributes: { country: 'DE', plan: 'pro', age: 28 } };
const userB: FlagUser = { id: 'user-b', attributes: { country: 'US', plan: 'free', age: 17 } };
const userNoAttrs: FlagUser = { id: 'user-no-attrs' };

// ---------------------------------------------------------------------------
// isEnabled
// ---------------------------------------------------------------------------

describe('isEnabled', () => {
  it('returns false for unknown flags', () => {
    const client = makeClient();
    expect(client.isEnabled('nonexistent')).toBe(false);
  });

  it('returns false when flag is disabled', () => {
    const client = makeClient({
      dark_mode: { enabled: false, defaultValue: true },
    });
    expect(client.isEnabled('dark_mode')).toBe(false);
  });

  it('returns default value when enabled with no rules', () => {
    const client = makeClient({
      dark_mode: { enabled: true, defaultValue: true },
    });
    expect(client.isEnabled('dark_mode')).toBe(true);
  });

  it('respects env override (true)', () => {
    const client = new FeatureFlagClient({
      flags: { dark_mode: { enabled: false, defaultValue: false } },
      envResolver: (name) => (name === 'dark_mode' ? 'true' : undefined),
    });
    expect(client.isEnabled('dark_mode')).toBe(true);
  });

  it('respects env override (1)', () => {
    const client = new FeatureFlagClient({
      flags: { flag1: { enabled: false, defaultValue: false } },
      envResolver: (name) => (name === 'flag1' ? '1' : undefined),
    });
    expect(client.isEnabled('flag1')).toBe(true);
  });

  it('returns false for env override = "false"', () => {
    const client = new FeatureFlagClient({
      flags: { flag1: { enabled: true, defaultValue: true } },
      envResolver: (name) => (name === 'flag1' ? 'false' : undefined),
    });
    expect(client.isEnabled('flag1')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Targeting rules
// ---------------------------------------------------------------------------

describe('targeting rules', () => {
  const flags = {
    premium_feature: {
      enabled: true,
      defaultValue: false,
      targetingRules: [
        {
          rules: [{ attribute: 'plan', operator: 'eq' as const, value: 'pro' }],
          value: true,
        },
      ],
    } satisfies FlagConfig,
  };

  it('matches eq rule', () => {
    const client = makeClient(flags);
    expect(client.isEnabled('premium_feature', userA)).toBe(true);
  });

  it('does not match eq rule', () => {
    const client = makeClient(flags);
    expect(client.isEnabled('premium_feature', userB)).toBe(false);
  });

  it('matches neq rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'country', operator: 'neq', value: 'US' }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(false);
  });

  it('matches in rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'country', operator: 'in', value: ['DE', 'AT'] }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(false);
  });

  it('matches contains rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'country', operator: 'contains', value: 'D' }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true); // 'DE' contains 'D'
    expect(client.isEnabled('flag', userB)).toBe(false); // 'US' does not contain 'D'
  });

  it('matches gt/lt numeric rules', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'age', operator: 'gte', value: 18 }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(false);
  });

  it('matches gt rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'age', operator: 'gt', value: 20 }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(false);
  });

  it('matches lt rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'age', operator: 'lt', value: 20 }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(false);
    expect(client.isEnabled('flag', userB)).toBe(true);
  });

  it('matches lte rule', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'age', operator: 'lte', value: 28 }], value: true },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(true);
  });

  it('skips targeting when user has no matching attribute', () => {
    const client = makeClient(flags);
    expect(client.isEnabled('premium_feature', userNoAttrs)).toBe(false);
  });

  it('skips targeting when no user provided', () => {
    const client = makeClient(flags);
    expect(client.isEnabled('premium_feature')).toBe(false);
  });

  it('targeting rule with non-boolean value returns false for isEnabled', () => {
    const client = makeClient({
      flag: {
        enabled: true,
        defaultValue: false,
        targetingRules: [
          { rules: [{ attribute: 'plan', operator: 'eq', value: 'pro' }], value: 'premium' },
        ],
      },
    });
    expect(client.isEnabled('flag', userA)).toBe(false); // value is string, not true
  });
});

// ---------------------------------------------------------------------------
// Percentage rollout
// ---------------------------------------------------------------------------

describe('percentage rollout', () => {
  it('splits users deterministically', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: true, rolloutPercentage: 50 },
    });
    const a = client.isEnabled('flag', userA);
    const b = client.isEnabled('flag', userB);
    expect(client.isEnabled('flag', userA)).toBe(a);
    expect(client.isEnabled('flag', userB)).toBe(b);
  });

  it('0% rollout means nobody gets it', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: true, rolloutPercentage: 0 },
    });
    expect(client.isEnabled('flag', userA)).toBe(false);
  });

  it('100% rollout means everyone gets it', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: true, rolloutPercentage: 100 },
    });
    expect(client.isEnabled('flag', userA)).toBe(true);
    expect(client.isEnabled('flag', userB)).toBe(true);
  });

  it('rollout is skipped when no user provided', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: true, rolloutPercentage: 0 },
    });
    // No user → rollout skipped → falls to default (true)
    expect(client.isEnabled('flag')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Variants (A/B testing)
// ---------------------------------------------------------------------------

describe('variants', () => {
  const flags = {
    button_color: {
      enabled: true,
      defaultValue: 'blue',
      variants: [
        { variant: 'red', percentage: 50 },
        { variant: 'green', percentage: 50 },
      ],
    } satisfies FlagConfig,
  };

  it('assigns a variant deterministically', () => {
    const client = makeClient(flags);
    const v1 = client.getVariant('button_color', userA);
    const v2 = client.getVariant('button_color', userA);
    expect(v1).toBe(v2);
    expect(['red', 'green']).toContain(v1);
  });

  it('returns undefined for disabled flag', () => {
    const client = makeClient({
      button_color: {
        enabled: false,
        defaultValue: 'blue',
        variants: [
          { variant: 'red', percentage: 50 },
          { variant: 'green', percentage: 50 },
        ],
      },
    });
    expect(client.getVariant('button_color', userA)).toBeUndefined();
  });

  it('returns undefined for flag without variants', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: true },
    });
    expect(client.getVariant('flag', userA)).toBeUndefined();
  });

  it('returns undefined when env override is active', () => {
    const client = new FeatureFlagClient({
      flags,
      envResolver: (name) => (name === 'button_color' ? 'true' : undefined),
    });
    expect(client.getVariant('button_color', userA)).toBeUndefined();
  });

  it('returns undefined for unknown flag', () => {
    const client = makeClient();
    expect(client.getVariant('nonexistent', userA)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// evaluate (typed values)
// ---------------------------------------------------------------------------

describe('evaluate', () => {
  it('returns undefined for unknown flag', () => {
    const client = makeClient();
    expect(client.evaluate('nope')).toBeUndefined();
  });

  it('returns string value', () => {
    const client = makeClient({
      theme: { enabled: true, defaultValue: 'dark' },
    });
    expect(client.evaluate<string>('theme')).toBe('dark');
  });

  it('returns number value', () => {
    const client = makeClient({
      limit: { enabled: true, defaultValue: 100 },
    });
    expect(client.evaluate<number>('limit')).toBe(100);
  });

  it('returns undefined when disabled', () => {
    const client = makeClient({
      theme: { enabled: false, defaultValue: 'dark' },
    });
    expect(client.evaluate('theme')).toBeUndefined();
  });

  it('parses number from env override', () => {
    const client = new FeatureFlagClient({
      flags: { limit: { enabled: true, defaultValue: 100 } },
      envResolver: (name) => (name === 'limit' ? '42' : undefined),
    });
    expect(client.evaluate<number>('limit')).toBe(42);
  });

  it('falls back to default for non-numeric env on number flag', () => {
    const client = new FeatureFlagClient({
      flags: { limit: { enabled: true, defaultValue: 100 } },
      envResolver: (name) => (name === 'limit' ? 'not-a-number' : undefined),
    });
    expect(client.evaluate<number>('limit')).toBe(100);
  });

  it('returns env string value for string flag', () => {
    const client = new FeatureFlagClient({
      flags: { theme: { enabled: false, defaultValue: 'dark' } },
      envResolver: (name) => (name === 'theme' ? 'light' : undefined),
    });
    expect(client.evaluate<string>('theme')).toBe('light');
  });

  it('resolves targeting rule value for evaluate', () => {
    const client = makeClient({
      plan: {
        enabled: true,
        defaultValue: 'free',
        targetingRules: [
          { rules: [{ attribute: 'plan', operator: 'eq', value: 'pro' }], value: 'premium' },
        ],
      },
    });
    expect(client.evaluate<string>('plan', userA)).toBe('premium');
    expect(client.evaluate<string>('plan', userB)).toBe('free');
  });

  it('resolves variant via evaluate', () => {
    const client = makeClient({
      button_color: {
        enabled: true,
        defaultValue: 'blue',
        variants: [
          { variant: 'red', percentage: 50 },
          { variant: 'green', percentage: 50 },
        ],
      },
    });
    const val = client.evaluate<string>('button_color', userA);
    expect(['red', 'green']).toContain(val);
  });

  it('evaluate returns undefined when rollout excludes user', () => {
    const client = makeClient({
      flag: { enabled: true, defaultValue: 'yes', rolloutPercentage: 0 },
    });
    expect(client.evaluate('flag', userA)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Flag management
// ---------------------------------------------------------------------------

describe('flag management', () => {
  it('setFlags adds new flags', () => {
    const client = makeClient();
    client.setFlags({ new_flag: { enabled: true, defaultValue: true } });
    expect(client.isEnabled('new_flag')).toBe(true);
  });

  it('removeFlag removes a flag', () => {
    const client = makeClient({ flag: { enabled: true, defaultValue: true } });
    client.removeFlag('flag');
    expect(client.isEnabled('flag')).toBe(false);
  });

  it('getFlagConfig returns raw config', () => {
    const config: FlagConfig = { enabled: true, defaultValue: false };
    const client = makeClient({ flag: config });
    expect(client.getFlagConfig('flag')).toEqual(config);
  });

  it('getFlagConfig returns undefined for unknown', () => {
    const client = makeClient();
    expect(client.getFlagConfig('nonexistent')).toBeUndefined();
  });

  it('listFlags returns all keys', () => {
    const client = makeClient({
      a: { enabled: true, defaultValue: true },
      b: { enabled: false, defaultValue: false },
    });
    expect(client.listFlags()).toEqual(expect.arrayContaining(['a', 'b']));
  });
});

// ---------------------------------------------------------------------------
// Default env resolver
// ---------------------------------------------------------------------------

describe('default env resolver', () => {
  it('uses process.env when no custom resolver is provided', () => {
    const original = process.env.FEATURE_MY_FLAG;
    process.env.FEATURE_MY_FLAG = 'true';
    try {
      const client = new FeatureFlagClient({
        flags: { my_flag: { enabled: false, defaultValue: false } },
      });
      expect(client.isEnabled('my_flag')).toBe(true);
    } finally {
      if (original === undefined) {
        delete process.env.FEATURE_MY_FLAG;
      } else {
        process.env.FEATURE_MY_FLAG = original;
      }
    }
  });

  it('uses custom env prefix', () => {
    const original = process.env.FF_MY_FLAG;
    process.env.FF_MY_FLAG = 'true';
    try {
      const client = new FeatureFlagClient({
        flags: { my_flag: { enabled: false, defaultValue: false } },
        envPrefix: 'FF_',
      });
      expect(client.isEnabled('my_flag')).toBe(true);
    } finally {
      if (original === undefined) {
        delete process.env.FF_MY_FLAG;
      } else {
        process.env.FF_MY_FLAG = original;
      }
    }
  });
});
