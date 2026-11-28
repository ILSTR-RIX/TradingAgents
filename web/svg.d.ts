// Copyright 2026 ILSTR-RIX
// SPDX-License-Identifier: Apache-2.0
/** An SVG the server imports `with { type: "text" }`: its text. */
declare module "*.svg" {
  var contents: string;
  export = contents;
}
