// ============================================================================
// ts-feature-flag — Lightweight TypeScript Feature Flag Engine
// ============================================================================

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Supported flag value types */
export type FlagValue = boolean | string | number;

/** A user/context for flag evaluation */
export interface FlagUser {
  /** Unique user identifier (used for percentage rollouts) */
  id: string;
  /** Optional attributes for targeting rules */
  attributes?: Record<string, string | number | boolean>;
}

/** Targeting rule that matches against user attributes */
export interface TargetingRule {
  /** Attribute name on the user to check */
  attribute: string;
  /** Comparison operator */
  operator: 'eq' | 'neq' | 'in' | 'contains' | 'gt' | 'lt' | 'gte' | 'lte';
  /** Value to compare against */
  value: string | number | boolean | readonly (string | number)[];
}

/** Distribution of traffic across variants for A/B testing */
export interface VariantDistribution<T extends string = string> {
  /** Variant name */
  variant: T;
  /** Percentage of traffic (0–100) */
  percentage: number;
}

/** Configuration for a single feature flag */
export interface FlagConfig<T extends FlagValue = FlagValue> {
  /** Whether the flag is enabled at all */
  enabled: boolean;
  /** Default value when enabled but no rule matches */
  defaultValue: T;
  /** Percentage of users who should see this flag as enabled (0–100) */
  rolloutPercentage?: number;
  /** Targeting rules — evaluated in order, first match wins */
  targetingRules?: Array<{
    rules: TargetingRule[];
    value: T;
  }>;
  /** A/B variant distribution (mutually exclusive with defaultValue when present) */
  variants?: VariantDistribution[];
}

/** A map of flag names to their configurations */
export type FlagMap = Record<string, FlagConfig>;

/** Resolver that reads flag overrides from environment variables */
export type EnvResolver = (flagName: string) => string | undefined;

/** Options for the FeatureFlagClient */
export interface FeatureFlagClientOptions {
  /** Initial set of flags */
  flags?: FlagMap;
  /** Custom environment resolver (default: reads from process.env) */
  envResolver?: EnvResolver;
  /** Environment variable prefix (default: "FEATURE_") */
  envPrefix?: string;
}

// ---------------------------------------------------------------------------
// Hashing utility (deterministic, zero-dep)
// ---------------------------------------------------------------------------

/**
 * Simple deterministic hash for a string.
 * Returns a value between 0–100 for percentage rollouts.
 * Uses a fast FNV-1a inspired approach.
 */
function hashToPercentage(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = (hash * 16777619) >>> 0;
  }
  return (hash % 10000) / 100; // 0.00 – 99.99
}

// ---------------------------------------------------------------------------
// Flag evaluation
// ---------------------------------------------------------------------------

function evaluateTargetingRule(
  user: FlagUser,
  rules: TargetingRule[]
): boolean {
  return rules.every((rule) => {
    const attrValue = user.attributes?.[rule.attribute];
    if (attrValue === undefined) return false;

    switch (rule.operator) {
      case 'eq':
        return attrValue === rule.value;
      case 'neq':
        return attrValue !== rule.value;
      case 'in':
        return Array.isArray(rule.value) && rule.value.includes(attrValue as string | number);
      case 'contains':
        return String(attrValue).includes(String(rule.value));
      case 'gt':
        return typeof attrValue === 'number' && typeof rule.value === 'number' && attrValue > rule.value;
      case 'lt':
        return typeof attrValue === 'number' && typeof rule.value === 'number' && attrValue < rule.value;
      case 'gte':
        return typeof attrValue === 'number' && typeof rule.value === 'number' && attrValue >= rule.value;
      case 'lte':
        return typeof attrValue === 'number' && typeof rule.value === 'number' && attrValue <= rule.value;
      default:
        return false;
    }
  });
}

function resolveVariant(
  flagKey: string,
  userId: string,
  variants: VariantDistribution[]
): string | undefined {
  const hash = hashToPercentage(`${flagKey}:${userId}`);
  let cumulative = 0;
  for (const v of variants) {
    cumulative += v.percentage;
    if (hash < cumulative) {
      return v.variant;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// FeatureFlagClient
// ---------------------------------------------------------------------------

/**
 * Lightweight feature flag client with:
 * - Typed flag keys
 * - Environment variable overrides
 * - User targeting rules
 * - Percentage rollouts
 * - A/B variant assignment
 */
export class FeatureFlagClient {
  private flags: FlagMap;
  private envResolver: EnvResolver;
  private envPrefix: string;

  constructor(options: FeatureFlagClientOptions = {}) {
    this.flags = { ...(options.flags ?? {}) };
    this.envPrefix = options.envPrefix ?? 'FEATURE_';
    this.envResolver =
      options.envResolver ??
      ((name: string) => {
        if (typeof process !== 'undefined' && process.env) {
          return process.env[`${this.envPrefix}${name.toUpperCase()}`];
        }
        return undefined;
      });
  }

  // -- Flag management -------------------------------------------------------

  /** Register or update one or more flags */
  setFlags(flags: FlagMap): void {
    Object.assign(this.flags, flags);
  }

  /** Remove a flag by key */
  removeFlag(key: string): void {
    delete this.flags[key];
  }

  /** Get the raw flag config (for debugging / admin UIs) */
  getFlagConfig(key: string): FlagConfig | undefined {
    return this.flags[key];
  }

  /** List all registered flag keys */
  listFlags(): string[] {
    return Object.keys(this.flags);
  }

  // -- Evaluation ------------------------------------------------------------

  /**
   * Evaluate a boolean flag for the given user (or anonymously).
   *
   * Resolution order:
   * 1. Environment variable override (FEATURE_<FLAG_NAME>=true/false)
   * 2. Flag disabled → false
   * 3. Targeting rules (first matching rule wins)
   * 4. Percentage rollout
   * 5. Default value
   */
  isEnabled(key: string, user?: FlagUser): boolean {
    const config = this.flags[key];
    if (!config) return false;

    // 1. Env override
    const envVal = this.envResolver(key);
    if (envVal !== undefined) {
      return envVal === 'true' || envVal === '1';
    }

    // 2. Disabled
    if (!config.enabled) return false;

    // 3. Targeting rules
    if (user && config.targetingRules) {
      for (const rule of config.targetingRules) {
        if (evaluateTargetingRule(user, rule.rules)) {
          return rule.value === true;
        }
      }
    }

    // 4. Percentage rollout
    if (user && typeof config.rolloutPercentage === 'number') {
      return hashToPercentage(`${key}:${user.id}`) < config.rolloutPercentage;
    }

    // 5. Default
    return config.defaultValue === true;
  }

  /**
   * Evaluate a flag and return its typed value.
   * Same resolution order as isEnabled but returns the full value.
   */
  evaluate<T extends FlagValue>(key: string, user?: FlagUser): T | undefined {
    const config = this.flags[key] as FlagConfig<T> | undefined;
    if (!config) return undefined;

    // 1. Env override
    const envVal = this.envResolver(key);
    if (envVal !== undefined) {
      if (typeof config.defaultValue === 'boolean') {
        return (envVal === 'true' || envVal === '1') as unknown as T;
      }
      if (typeof config.defaultValue === 'number') {
        const num = Number(envVal);
        return (isNaN(num) ? config.defaultValue : num) as unknown as T;
      }
      return envVal as unknown as T;
    }

    // 2. Disabled
    if (!config.enabled) return undefined;

    // 3. Targeting rules
    if (user && config.targetingRules) {
      for (const rule of config.targetingRules) {
        if (evaluateTargetingRule(user, rule.rules)) {
          return rule.value;
        }
      }
    }

    // 4. Variant A/B
    if (user && config.variants && config.variants.length > 0) {
      const variant = resolveVariant(key, user.id, config.variants);
      if (variant !== undefined) {
        return variant as unknown as T;
      }
    }

    // 5. Percentage rollout (for boolean)
    if (user && typeof config.rolloutPercentage === 'number') {
      const inRollout = hashToPercentage(`${key}:${user.id}`) < config.rolloutPercentage;
      if (!inRollout) return undefined;
    }

    // 6. Default
    return config.defaultValue;
  }

  /**
   * Get the A/B test variant for a flag and user.
   * Returns the variant name or undefined.
   */
  getVariant(key: string, user: FlagUser): string | undefined {
    const config = this.flags[key];
    if (!config || !config.enabled || !config.variants) return undefined;

    // Env override skips variant
    const envVal = this.envResolver(key);
    if (envVal !== undefined) return undefined;

    return resolveVariant(key, user.id, config.variants);
  }
}
