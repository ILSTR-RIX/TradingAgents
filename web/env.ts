// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * Imported first, before anything reads the environment. Compose sets every variable it lists, empty when not
 * given, and the settings warn on each empty one; unset, they read as not given, which is what an empty field
 * in Coolify means. The page is Indonesian, so the engine speaks Indonesian too unless TRADINGAGENTS_LANG says
 * otherwise (the catalog reads it once, when it loads).
 */
for (const [name, value] of Object.entries(process.env)) if (!value?.trim()) delete process.env[name];
process.env.TRADINGAGENTS_LANG ??= "id";
