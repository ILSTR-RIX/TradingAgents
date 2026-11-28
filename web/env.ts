// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * Imported first: Compose sets every variable it lists, empty when not given, and the settings warn on each
 * empty one. Unset, they read as not given, which is what an empty field in Coolify means.
 */
for (const [name, value] of Object.entries(process.env)) if (!value?.trim()) delete process.env[name];
