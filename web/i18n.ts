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

/** A notice the engine sent, by its code; one this page does not know keeps the engine's text. */
export function noticeText(code: string, text: string, retry?: { attempt: number; of: number }): string {
  if (code === "model_retry" && retry)
    return `Model tidak menjawab dengan benar; diminta ulang (percobaan ${retry.attempt} dari ${retry.of}).`;
  const known: Record<string, string> = {
    answer_cut: "Jawaban terpotong karena batas panjang keluaran model.",
    answer_empty: "Waktu habis sebelum jawaban sempat ditulis.",
    context_elided: "Sebagian hasil lama disingkat agar muat di konteks model.",
    memory_failed: "Memori tidak bisa dibaca atau disimpan kali ini.",
    cap_steps: "Batas langkah tercapai; jawaban ditulis dari yang sudah terkumpul.",
    cap_subagents: "Batas jumlah agent tercapai; jawaban ditulis dari yang sudah terkumpul.",
    cap_tokens: "Batas token tercapai; jawaban ditulis dari yang sudah terkumpul.",
    cap_time: "Batas waktu tercapai; jawaban ditulis dari yang sudah terkumpul.",
  };
  return known[code] ?? text;
}

/** A failure in Indonesian, with the engine's own words after it for the details. */
export function errorText({ kind, message }: Pick<ErrorInfo, "kind" | "message">): string {
  const known: Record<string, string> = {
    auth: "API key model ditolak. Periksa TRADINGAGENTS_MODEL_API_KEY atau key provider di Coolify.",
    rate_limited: "Model sedang membatasi permintaan. Coba lagi sebentar lagi.",
    context:
      "Pertanyaan ini butuh konteks lebih besar dari kemampuan model. Persempit pertanyaan atau mulai session baru.",
    provider: "Penyedia model mengalami gangguan.",
    content_filter: "Jawaban diblokir oleh filter konten penyedia model.",
    internal: "Terjadi kesalahan internal.",
  };
  const said = known[kind];
  return said ? `${said} (${message})` : message;
}

/** How a question ended, for the line under it. */
export const STATUS_TEXT: Record<string, string> = {
  completed: "selesai",
  capped: "berhenti di batas",
  cancelled: "dihentikan",
  failed: "gagal",
  interrupted: "server berhenti saat pertanyaan berjalan",
};
