# ts-feature-flag ⚡

> Lightweight TypeScript feature flag engine with typed flag keys, env resolution, user targeting, percentage rollouts, and A/B variant assignment. **Zero dependencies.**

## Install

```bash
npm install ts-feature-flag
```

## Quick Start

```typescript
import { FeatureFlagClient } from 'ts-feature-flag';

const client = new FeatureFlagClient({
  flags: {
    dark_mode: { enabled: true, defaultValue: true },
    new_dashboard: {
      enabled: true,
      defaultValue: false,
      rolloutPercentage: 25, // 25% of users
    },
    premium_feature: {
      enabled: true,
      defaultValue: false,
      targetingRules: [
        {
          rules: [{ attribute: 'plan', operator: 'eq', value: 'pro' }],
          value: true,
        },
      ],
    },
    button_color: {
      enabled: true,
      defaultValue: 'blue',
      variants: [
        { variant: 'red', percentage: 50 },
        { variant: 'green', percentage: 50 },
      ],
    },
  },
});

// Simple boolean flag
const darkMode = client.isEnabled('dark_mode'); // true

// With user context for rollout
const user = { id: 'user-123', attributes: { plan: 'pro' } };
const dashboard = client.isEnabled('new_dashboard', user); // deterministic based on user id

// Targeting rules
const premium = client.isEnabled('premium_feature', user); // true (plan === 'pro')

// A/B testing
const color = client.getVariant('button_color', user); // 'red' or 'green'
```

## Features

- ✅ **Typed flag keys** — Full TypeScript support with strict mode
- ✅ **Env overrides** — Set `FEATURE_DARK_MODE=true` to override any flag
- ✅ **User targeting** — Attribute-based rules with `eq`, `neq`, `in`, `contains`, `gt`, `lt`, `gte`, `lte`
- ✅ **Percentage rollouts** — Deterministic hash-based distribution
- ✅ **A/B variants** — Assign users to test groups consistently
- ✅ **Zero dependencies** — Lightweight and secure
- ✅ **Child logger pattern** — Set flags at runtime, update dynamically

## API

### `new FeatureFlagClient(options?)`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `flags` | `FlagMap` | `{}` | Initial flag configurations |
| `envResolver` | `(name) => string \| undefined` | `process.env` | Custom env variable resolver |
| `envPrefix` | `string` | `"FEATURE_"` | Prefix for env variable names |

### `isEnabled(key, user?)` → `boolean`

Evaluate a boolean flag. Resolution order: env override → enabled check → targeting rules → percentage rollout → default.

### `evaluate<T>(key, user?)` → `T | undefined`

Evaluate a flag returning its typed value (string, number, or boolean).

### `getVariant(key, user)` → `string | undefined`

Get the A/B test variant assigned to a user.

### `setFlags(flags)`, `removeFlag(key)`, `getFlagConfig(key)`, `listFlags()`

Flag management methods for runtime updates.

## Targeting Rules

```typescript
targetingRules: [
  {
    rules: [
      { attribute: 'country', operator: 'in', value: ['DE', 'AT', 'CH'] },
      { attribute: 'age', operator: 'gte', value: 18 },
    ],
    value: true,
  },
]
```

All rules in a group must match (AND logic). First matching group wins.

## License

MIT © [AVANT-ICONIC](https://github.com/ava-avant-iconic)
