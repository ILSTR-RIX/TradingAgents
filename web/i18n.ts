// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * What the web page says, in Indonesian. Terms the terminal and the docs use (tool names, agent names,
 * slash commands, auto and plan mode) stay as they are; what each one is doing is said in Indonesian.
 * The engine's own wording (an answer, a provider's error) is passed through as it came.
 */
import type { ErrorInfo } from "../src/contracts/index.js";

/** What each tool does, as the activity row says it beside the tool's name. */
const TOOLS: Record<string, string> = {
  quote: "harga terakhir",
  price_history: "riwayat harga",
  returns_risk: "imbal hasil dan risiko",
  beta: "beta terhadap pasar",
  correlation: "korelasi antar instrumen",
  technicals: "indikator teknikal",
  indicators: "indikator teknikal",
  profile: "profil perusahaan",
  statements: "laporan keuangan",
  estimates: "estimasi analis",
  ownership: "kepemilikan saham",
  corporate_actions: "split dan dividen",
  filings: "daftar dokumen filing",
  filing_section: "membaca bagian filing",
  news: "berita",
  article: "membaca artikel",
  markets: "kondisi pasar hari ini",
  macro_series: "data makro",
  prediction_markets: "peluang dari prediction market",
  find_instrument: "mencari instrumen",
  screen: "menyaring perusahaan satu sektor",
  comps: "perbandingan valuasi dengan pesaing",
  dcf: "valuasi DCF",
  calc: "menghitung",
  portfolio_risk: "risiko portofolio",
  optimize_portfolio: "optimasi bobot portofolio",
  tauric_view: "sintesis Tauric AI",
  evidence: "membuka ulang hasil tercatat",
  use_skill: "memakai skill",
  save_note: "menyimpan catatan",
  record_decision: "mencatat keputusan",
  recall_memory: "membaca memori",
};

/** A tool's activity: its name, what it does in Indonesian when known, and what it was asked. */
export function toolActivity(name: string, label: string): { name: string; about?: string; label: string } {
  const about = TOOLS[name];
  return { name, ...(about ? { about } : {}), label };
}

/**
 * A failure as the page says it. The engine says its own failures in Indonesian already; a provider's are its
 * own words, so they get an Indonesian lead. A refused key says where the web's keys are set, not /login.
 */
export function errorText({ kind, message }: Pick<ErrorInfo, "kind" | "message">): string {
  const known: Record<string, string> = {
    auth: "API key model ditolak. Periksa TRADINGAGENTS_MODEL_API_KEY atau key provider di Coolify.",
    rate_limited: "Model sedang membatasi permintaan. Coba lagi sebentar lagi.",
    provider: "Penyedia model mengalami gangguan.",
    internal: "Terjadi kesalahan internal.",
  };
  const said = known[kind];
  return said ? `${said} (${message})` : message;
}
