// Copyright 2026 ILSTR-RIX
// Translation of messages.ts, Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/**
 * The catalog in Indonesian, used when TRADINGAGENTS_LANG=id (messages.ts). Terms people type or see named
 * elsewhere stay as they are: slash commands, flags, tool, agent and skill names, auto and plan mode, provider
 * names. A key missing here is said in English, so a newer catalog still reads whole.
 *
 * Text the model reads (a tool's result or refusal, the run's closing question block, the line that runs a
 * plan) and text a script may read stay English: they are listed in KeptInEnglish and cannot be given here.
 * Style: no em-dash and no middle dot.
 */
import type { Catalog } from "./messages.js";

/** Read by the model, matched as text, or read by scripts: never translated. */
type KeptInEnglish =
  | "app.runPlan"
  | "ask.questions"
  | "tool.askShown"
  | "tool.askedAlready"
  | "tool.skillLoaded"
  | "app.usagePlain"
  | "run.memoryUnreadable"
  | "run.memoryHeld"
  | "run.timeLimitReached"
  | "file.damagedAt"
  | Extract<keyof Catalog, `call.${string}`>
  | "data.notAvailable"
  | "data.needsKey"
  | "data.listingNotServed"
  | "data.attempt"
  | "data.fellBack"
  | "data.batchFellBack"
  | "data.sourceAfter"
  | "data.source"
  | "data.answerTooLong";

export type Translation = {
  [K in Exclude<keyof Catalog, KeptInEnglish>]?: (...params: Parameters<Catalog[K]>) => string;
};

/** What the catalog shares with its translations, so neither imports the other's values. */
export type Shared = {
  duration(ms: number): string;
  tokens(count: number): string;
  formatBytes(bytes: number): string;
  signUpUrl: string;
};

const CAP_WORDS: Record<string, string> = {
  steps: "langkah",
  subagents: "jumlah agent",
  tokens: "token",
  time: "waktu",
};

const KEY_PURPOSE = "AI dan data";

/** The built-in agents' and skills' descriptions as /agents and /skills show them; the model reads the English ones. */
const AGENT_DESCRIPTIONS: Record<string, string> = {
  equity:
    "Bisnis dan kinerja sebuah perusahaan: laporan keuangan dan filing, estimasi analis, multiple valuasi dan perusahaan pembanding, kepemilikan dan aksi korporasi, serta berita dan peristiwa perusahaan.",
  macro:
    "Ekonomi dan pasar secara keseluruhan: pertumbuhan, tenaga kerja, inflasi, bank sentral dan suku bunga, kurva imbal hasil (yield curve), kredit dan volatilitas, sektor dan pergerakan lintas aset, peluang yang diperhitungkan pasar untuk suatu peristiwa, serta berita makro dan pasar.",
  quant:
    "Bagaimana instrumen diperdagangkan, dalam angka: return di beberapa rentang waktu, volatilitas dan drawdown, korelasi dan beta, indikator teknikal, screening sektor, serta sentimen dan posisi pasar di sekitar suatu saham bila datanya ada.",
  risk: "Apa yang bisa membuat suatu posisi merugi: drawdown dan risiko ekor (tail risk), volatilitas dan beta dalam konteksnya, kekuatan neraca, dan peristiwa ke depan, beserta tanda awal yang menunjukkan masing-masing.",
};

const SKILL_DESCRIPTIONS: Record<string, string> = {
  "company-snapshot":
    "Gambaran singkat satu saham: apa perusahaannya, harga dan pergerakan terakhirnya, valuasi, pandangan analis, tanggal laporan laba berikutnya, dan berita terbaru. Dipakai saat pengguna meminta gambaran umum sebuah perusahaan, bagaimana kinerja sebuah saham, atau hal yang perlu diketahui tentangnya secara sekilas.",
  "dcf-valuation":
    "Nilai intrinsik perusahaan dari discounted cash flow (DCF), dengan setiap asumsi disebutkan dan tabel sensitivitas. Dipakai saat pengguna menanyakan berapa nilai sebuah perusahaan, apakah harganya terlalu mahal atau murah menurut fundamentalnya, atau meminta DCF.",
  "earnings-preview":
    "Apa yang perlu ditunjukkan laporan laba perusahaan berikutnya: tanggalnya, konsensus EPS dan pendapatan, tren hasil terakhir, pergerakan saham menjelang laporan, dan hal yang perlu dicermati. Dipakai saat pengguna menanyakan laporan laba yang akan datang, apa yang bisa diharapkan dari laporan itu, atau apa yang perlu ditunjukkannya.",
  "earnings-review":
    "Apa yang ditunjukkan kuartal terakhir yang dilaporkan perusahaan: hasil dibandingkan tahun sebelumnya, margin dan arus kas, serta pendorongnya menurut manajemen. Dipakai saat pengguna menanyakan bagaimana kuartal atau hasil terakhir sebuah perusahaan.",
  "filing-review":
    "Isi 10-K atau 10-Q terbaru perusahaan pada bagian faktor risiko dan pembahasan manajemen, serta apa yang berubah dari filing setahun sebelumnya. Dipakai saat pengguna menanyakan risiko perusahaan seperti yang diungkapkannya, isi filing-nya, atau apa yang berubah di dalamnya.",
  "full-analysis":
    "Analisis riset lengkap satu perusahaan: bisnis dan kinerjanya, valuasi, pergerakan sahamnya, latar makro, risiko dan rentang kemungkinan hasil, ditimbang menjadi satu pandangan. Dipakai saat pengguna meminta analisis sebuah perusahaan, atau pandangan, peringkat, atau rekomendasi atasnya.",
  "macro-outlook":
    "Kondisi ekonomi AS dan gambaran makro pasar: pertumbuhan, tenaga kerja, inflasi, suku bunga kebijakan dan ekspektasinya, kurva imbal hasil, kredit dan volatilitas. Dipakai saat pengguna menanyakan ekonomi, The Fed, suku bunga atau inflasi, atau meminta latar makro.",
  "market-brief":
    "Apa yang menggerakkan pasar di sesi terakhir dan mengapa: indeks, sektor, saham dengan pergerakan terbesar, suku bunga, komoditas dan kripto, beserta berita di baliknya. Dipakai saat pengguna menanyakan bagaimana pasar hari ini, apa yang bergerak, atau meminta ringkasan harian.",
  "performance-comparison":
    "Dua sampai lima instrumen berdampingan: return di beberapa rentang waktu, volatilitas, drawdown, return yang disesuaikan risiko, beta terhadap pasar, dan untuk perusahaan, fundamental dan valuasi. Dipakai saat pengguna meminta perbandingan saham, reksa dana atau instrumen lain, kinerja satu terhadap yang lain, atau mana yang lebih baik menurut suatu ukuran.",
  "portfolio-review":
    "Bagaimana sekumpulan kepemilikan berperilaku bersama: bobot dan konsentrasi, korelasi, volatilitas gabungan, drawdown dan risiko ekor, porsi risiko tiap kepemilikan, dan beta terhadap acuan (benchmark), dengan bobot alternatif bila diminta. Dipakai saat pengguna menanyakan seberapa berisiko atau terdiversifikasi sebuah portofolio, apa yang mendorong risikonya, bagaimana kepemilikannya saling bekerja, atau bagaimana perbandingannya dengan bobot lain.",
  "relative-valuation":
    "Valuasi perusahaan dibandingkan perusahaan sejenis berdasarkan multiple (P/E, forward P/E, PEG, price to book, price to sales), dan berapa nilainya pada median perusahaan sejenis. Dipakai saat pengguna menanyakan apakah sebuah perusahaan murah atau mahal dibanding yang lain, atau meminta perusahaan pembanding.",
  "risk-assessment":
    "Risiko memegang satu saham atau instrumen lain: risiko harga (volatilitas, drawdown, VaR, return yang disesuaikan risiko, beta terhadap pasar), kesehatan neraca, dan peristiwa yang bisa menggerakkannya, beserta hal yang akan mengubah pandangan. Dipakai saat pengguna menanyakan seberapa berisiko sebuah kepemilikan, potensi turunnya, atau apa yang bisa membuatnya merugi.",
  "scenario-analysis":
    "Skenario bull, base dan bear untuk sebuah perusahaan atau posisi, masing-masing dengan pendorongnya, nilai atau pergerakan yang tersirat, dan tanda bahwa skenario itu sedang terjadi. Dipakai saat pengguna menanyakan apa yang bisa terjadi, potensi naik dan turun, atau rentang di sekitar suatu pandangan.",
  "sector-review":
    "Satu sektor dalam suatu rentang waktu: kinerjanya terhadap pasar, posisinya dalam rotasi sektor, perusahaan yang memimpin dan tertinggal secara fundamental, dan sebaran valuasi di dalamnya. Dipakai saat pengguna menanyakan bagaimana kinerja sebuah sektor, apakah sektor itu memimpin atau tertinggal dari pasar, atau perusahaan mana yang memimpinnya.",
  "technical-analysis":
    "Tren, momentum, volatilitas dan level harga satu instrumen dari indikator teknikal dan riwayat harganya, dibaca sebagai bukti perilaku harga, bukan sebagai sinyal. Dipakai saat pengguna menanyakan grafik, tren, support dan resistance, apakah sesuatu tampak overbought atau oversold, atau indikator seperti RSI, MACD atau moving average.",
  "thesis-review":
    "Tantangan terstruktur terhadap suatu pandangan sebelum dijalankan: argumen devil's advocate yang menentangnya, pre-mortem, pemeriksaan seberapa beda pandangan itu dari konsensus, dan risiko yang bisa mematahkannya. Dipakai saat pengguna meminta uji ketahanan sebuah tesis, argumen tandingannya, atau apa yang akan membuktikan suatu pandangan salah.",
};

/** How a stored key is named when asked for: its provider's name, or the model server's. */
function keyLabel(name: string): string {
  const names: Record<string, string> = {
    model: "Server model",
    tauric: "Tauric",
    chatgpt: "Paket ChatGPT",
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
    deepseek: "DeepSeek",
    openrouter: "OpenRouter",
    "openai-compatible": "Server kompatibel OpenAI",
  };
  return names[name] ?? name;
}

/** The command list, each description starting in one column. */
function usage(app: string): string {
  const commands: [string, string][] = [
    ["", "mulai session di terminal ini"],
    ['-p "pertanyaan"', "jawab satu pertanyaan lalu cetak jawabannya"],
    ['-p "pertanyaan" --json', "cetak setiap event sebagai satu baris JSON"],
    ["--continue", "lanjutkan session terakhir (bisa dengan -p)"],
    ["--resume <id>", "lanjutkan sebuah session, di sini atau di akun Tauric Anda (bisa dengan -p)"],
    ["--limit key=value", "atur batas untuk run ini, misalnya question.time=20m (bisa berulang)"],
    ["sessions", "daftar session, terbaru dulu, termasuk yang di akun Tauric saat sync aktif"],
    ["sessions delete <id> [--yes]", "hapus session (beserta salinannya di akun Tauric Anda)"],
    ["sync on|off|status", "sinkronkan session dengan akun Tauric Anda"],
    [
      "key <name>",
      "simpan key: tauric, model (milik server), atau milik provider (diketik tersembunyi, atau di-pipe)",
    ],
    ["--model provider/id", "pakai model ini untuk run ini"],
    ["--reasoning level", "seberapa keras model bernalar di run ini: none sampai max"],
    ["login chatgpt", "pakai model dari paket ChatGPT Anda (mencetak alamat untuk dibuka)"],
    ["logout chatgpt", "keluar dari ChatGPT"],
    ["update", "perbarui ke rilis terbaru"],
  ];
  const width = Math.max(...commands.map(([command]) => `${app} ${command}`.trimEnd().length)) + 2;
  const lines = commands.map(([command, what]) => `  ${`${app} ${command}`.trimEnd().padEnd(width)}${what}`);
  return ["Penggunaan:", ...lines, `  ${app} --version`].join("\n");
}

export function indonesian({ duration, tokens, formatBytes, signUpUrl }: Shared): Translation {
  const getOne = () => `Dapatkan di ${signUpUrl}`;
  const plural = (count: number, word: string) => `${count} ${word}`;
  return {
    // Command line
    "cli.usage": ({ app }) => usage(app),
    "cli.unknownCommand": ({ command }) => `Perintah tidak dikenal: ${command}`,
    "cli.sayChatgpt": ({ app, command }) => `Penggunaan: ${app} ${command} chatgpt`,
    "cli.emptyQuestion": () => "Pertanyaannya kosong.",
    "cli.flagNotFor": ({ flag, command }) => `--${flag} tidak berlaku untuk ${command}.`,
    "cli.unexpectedArgument": ({ argument }) => `Argumen tidak terduga: ${argument}`,
    "cli.jsonNeedsPrompt": () => "--json butuh -p.",
    "cli.resumeOrContinue": () => "Pakai --resume atau --continue, jangan keduanya.",
    "cli.warning": ({ problem }) => `peringatan: ${problem}`,
    "cli.needsTerminal": ({ app }) =>
      `Session butuh terminal. Untuk menjawab satu pertanyaan, pakai: ${app} -p "pertanyaan"`,
    "cli.noSessionToContinue": () => "Belum ada session untuk dilanjutkan.",
    "cli.updateAvailable": ({ latest, current }) =>
      `TradingAgents ${latest} sudah tersedia (ini ${current}).`,
    "cli.upgradeWith": ({ command }) => `Jalankan ${command} untuk memperbarui.`,
    "update.promptTitle": ({ latest, current }) =>
      `TradingAgents ${latest} sudah tersedia (Anda memakai ${current})`,
    "update.now": () => "Perbarui sekarang",
    "update.nowDetail": ({ command }) => `menjalankan ${command}`,
    "update.skip": () => "Lewati",
    "update.skipDetail": () => "ditanyakan lagi saat start berikutnya",
    "update.skipVersion": () => "Lewati sampai versi berikutnya",
    "update.skipVersionDetail": ({ latest }) =>
      `ditanyakan lagi saat ada rilis yang lebih baru dari ${latest}`,
    "update.restart": ({ app }) => `Jalankan ${app} lagi untuk memakai versi baru.`,
    "update.commandFailed": ({ command, code }) =>
      `${command} berhenti dengan kode ${code}; tidak ada hal lain yang diubah.`,
    "update.updated": ({ from, to }) => `TradingAgents diperbarui dari ${from} ke ${to}.`,
    "update.current": ({ version }) => `TradingAgents ${version} adalah rilis terbaru.`,
    "update.none": () => "Tidak ada rilis untuk platform ini.",
    "update.notRelease": ({ install }) =>
      `Salinan ini bukan rilis yang terpasang, jadi tidak bisa memperbarui dirinya sendiri. Untuk memasang: ${install}`,
    "update.managed": () => "Salinan ini dipasang lewat package manager: perbarui lewat package manager itu.",
    "update.npm": ({ command }) => `Salinan ini dipasang lewat npm. Perbarui dengan: ${command}`,
    "update.unwritable": ({ dir, install }) =>
      `Anda tidak bisa menulis ke ${dir}, jadi salinan ini tidak bisa memperbarui dirinya sendiri. Pasang ulang dengan: ${install}`,
    "update.busy": () => "Ada pembaruan lain yang sedang berjalan.",
    "update.badChecksum": () => "Unduhan tidak cocok dengan checksum-nya; tidak ada yang diubah.",
    "update.noChecksum": ({ name }) =>
      `SHA256SUMS tidak punya satu checksum untuk ${name}; tidak ada yang diubah.`,
    "update.wontStart": () => "Versi baru tidak bisa berjalan di sistem ini; tidak ada yang diubah.",
    "update.failed": ({ reason }) => `Pembaruan gagal: ${reason}`,
    "cli.noSessions": () => "Belum ada session.",
    "cli.nameTheSession": ({ app }) => `Sebutkan session yang akan dihapus: ${app} sessions delete <id>`,
    "cli.deleteNeedsYes": () => "Tanpa terminal untuk konfirmasi, menghapus butuh --yes.",
    "cli.deleteHere": ({ id }) => `Hapus session ${id}?`,
    "cli.deleteEverywhere": ({ id }) => `Hapus session ${id} di sini dan dari akun Tauric Anda?`,
    "cli.nothingDeleted": () => "Tidak ada yang dihapus.",
    "cli.failed": ({ reason }) => `Berhenti: ${reason}`,
    "cli.untitledSession": () => "(tanpa pertanyaan)",
    "cli.inAccount": () => "(di akun Tauric Anda)",
    "cli.untitledAccount": () => "(tanpa judul)",
    "cli.continueOne": ({ app }) => `Lanjutkan salah satunya dengan: ${app} --resume <id>`,
    "cli.nameTheKey": ({ app, names }) =>
      `Sebutkan key yang akan disimpan: ${app} key <name>, salah satu dari ${names}`,
    "cli.keyPrompt": ({ name }) => `API key ${keyLabel(name)} (tidak ditampilkan): `,
    "cli.chooseModel": ({ providers, example }) =>
      `Key tersedia untuk ${providers}: pilih model dengan --model, misalnya --model ${example}`,
    "cli.nothingStored": () => "Tidak ada yang disimpan.",
    "cli.nothingStoredBecause": ({ reason }) => `Tidak ada yang disimpan: ${reason}`,
    "cli.envKeyWins": ({ variable }) =>
      `${variable} sudah diatur dan dipakai; key yang tersimpan dipakai setelah variabel itu dihapus.`,
    "cli.keyStored": ({ name, path }) =>
      `API key ${name === "model" ? "server model" : keyLabel(name)} disimpan di ${path}.`,
    "cli.setup": ({ app, baseUrlVar, modelVar, providers }) =>
      `Belum ada model yang diatur. Pilih salah satu:

  AI dan data Tauric            ${app} key tauric
                                ${getOne()}
  Paket ChatGPT Anda            ${app} login chatgpt
  Sebuah API key                ${app} key ${providers.join("|")},
                                atau variabelnya di environment, misalnya OPENAI_API_KEY
  Server kompatibel OpenAI      atur ${baseUrlVar} dan ${modelVar} (model sesuai nama di server),
                                dan kalau server butuh key: ${app} key model

Tauric API key juga membuka filing, laporan keuangan, berita, dan lainnya. Tanpa key itu, harga diambil
dari Yahoo dan peluang kejadian dari Polymarket; sisanya tidak tersedia.
`,

    // ChatGPT sign-in commands
    "chatgpt.noModel": ({ email, wanted, models }) =>
      `Masuk sebagai ${email}, tetapi ${wanted ? `paket ini tidak menyediakan ${wanted}` : "paket ini tidak mencantumkan model"}. Model: ${models.join(", ") || "tidak ada"}`,
    "chatgpt.using": ({ email, name, id, path, models, app }) =>
      `Masuk sebagai ${email}. Memakai ${name} (${id}) dari paket Anda (${path}).${
        models.some((other) => other !== id)
          ? `\nModel lain: ${models.filter((other) => other !== id).join(", ")}; pilih dengan: ${app} login chatgpt <model>`
          : ""
      }`,
    "chatgpt.notSignedIn": () => "Belum masuk ke ChatGPT.",
    "chatgpt.signedOut": () => "Sudah keluar dari ChatGPT.",
    "chatgpt.signedOutUnconfirmed": () =>
      "Sudah keluar di sini; OpenAI tidak bisa dihubungi untuk mencabut login, yang berakhir saat token-nya kedaluwarsa.",

    // Sync
    "sync.question": () => "Sinkronkan session ke akun Tauric Anda?",
    "sync.questionSubtitle": () => "Bisa dimatikan kapan saja.",
    "sync.turnOn": () => "Aktifkan",
    "sync.keepOff": () => "Biarkan mati",
    "sync.sends": () =>
      "Sync menyalin setiap session ke akun Tauric Anda saat disimpan: pertanyaan, jawaban, argumen dan hasil tool (data pasar, filing, berita), kerja para agent, apa pun yang diambil dari memori, dan untuk model DeepSeek, penalarannya. Data lengkap di balik setiap hasil dari Tauric ikut disalin; untuk sumber lain, dan untuk hasil yang terlalu besar, hanya teks yang dibaca model. Session di akun Anda yang tidak ada di komputer ini tampil di /resume dan di daftar sessions; membukanya menyalinnya ke sini, sebatas yang tersinkron. Mengaktifkannya menyalin session saat ini dari awal; mematikannya tidak menghapus apa pun yang sudah tersalin.",
    "sync.setButOverridden": ({ choice, path, variable, effective }) =>
      `Sync diatur ${choice} di ${path}, tetapi ${variable} membuatnya tetap ${effective}.`,
    "sync.isOn": ({ path }) => `Sync aktif (${path}).`,
    "sync.isOff": ({ path }) =>
      `Sync mati (${path}). Session yang sedang terbuka berhenti menyalin sebelum unggahan berikutnya.`,
    "sync.status": ({ state }) =>
      `Sync ${
        {
          unset:
            "belum diatur, jadi tidak ada yang disalin; session pertama yang dimulai di terminal akan bertanya",
          on: "aktif",
          onWithoutKey: "aktif, tetapi tidak ada Tauric API key, jadi tidak ada yang disalin",
          off: "mati",
        }[state]
      }.`,
    "sync.turnItWith": ({ app, to }) => `Ubah ke ${to} dengan: ${app} sync ${to}`,
    "sync.sayWhich": ({ app }) => `Penggunaan: ${app} sync on|off|status`,
    "sync.onWithoutKey": () => "Sync aktif, tetapi tidak ada Tauric API key, jadi tidak ada yang disalin.",

    // The terminal app
    "app.placeholder": () => "Tanya tentang perusahaan, pasar, atau filing",
    "app.getKey": () => `Dapatkan Tauric API untuk ${KEY_PURPOSE}: ${signUpUrl}`,
    "app.addKey": () => "Tambahkan key Anda dengan /login.",
    "app.tryLead": () => "Coba: ",
    "app.tryExamples": () =>
      "Apakah NVDA mahal dibanding pesaingnya? | Apa yang menggerakkan yield Treasury?",
    "app.keyHints": ({ separator }) => ["/help untuk perintah", "esc untuk berhenti"].join(separator),
    "report.title": () => "Laporan riset",
    "report.question": () => "Pertanyaan",
    "report.added": () => "Ditambahkan saat menyusun rencana",
    "report.sources": () => "Sumber",
    "report.written": ({ at }) => `${at.slice(0, 10)} ${at.slice(11, 16)} UTC`,
    "report.page": ({ page, count }) => `Halaman ${page} dari ${count}`,
    "app.mode": ({ mode }) => `mode ${mode}`,
    "app.modeSwitch": () => "shift+tab untuk ganti",
    "app.planAsk": () => "Jalankan rencana ini?",
    "app.planRun": () => "Run it",
    "app.planRunNote": () => "beralih ke mode auto",
    "app.planChange": () => "Ketik perubahan rencana",
    "app.resumeHint": ({ app, id }) => `Lanjutkan session ini: ${app} --resume ${id}`,
    "app.unknownCommand": ({ name }) => `/${name} bukan perintah; /help menampilkan daftarnya`,
    "app.afterThisAnswer": ({ name }) => `/${name} bisa dijalankan setelah jawaban ini`,
    "app.noCommand": () => "tidak ada perintah yang cocok",
    "app.noModelNow": () => "Tidak ada model yang bisa dipakai sekarang: /login menghubungkan provider.",
    "app.newSession": ({ id }) => `Session baru ${id}.`,
    "app.resumed": ({ id }) => `Melanjutkan session ${id}.`,
    "app.noOtherSessions": () => "Belum ada session lain di sini.",
    "app.resumeWhich": () => "Lanjutkan session yang mana?",
    "app.deleteHere": () => "Hapus session ini? enter / esc",
    "app.deleteEverywhere": () => "Hapus session ini di sini dan dari akun Tauric Anda? enter / esc",
    "app.deleted.here": () => "Session dihapus.",
    "app.deleted.everywhere": () => "Session dihapus di sini dan dari akun Tauric Anda.",
    "app.deleted.pending": () => "Dihapus di sini; salinan di akun Anda dihapus saat Tauric bisa dihubungi.",
    "app.deleted.account": () => "Session dihapus dari akun Tauric Anda.",
    "app.deleted.accountPending": () => "Salinan session di akun Anda dihapus saat Tauric bisa dihubungi.",
    "app.sessionNote": ({ ago, turns }) => `${ago}, ${turns} giliran`,
    "app.sessionInAccount": ({ ago }) => `${ago}, di akun Tauric Anda`,
    "app.copiedFromAccount": () => "Session disalin dari akun Tauric Anda.",
    "app.whatsNew": ({ version, item }) => `Baru di ${version}: ${item}`,
    "app.noNotes": ({ version }) => `Tidak ada catatan untuk ${version}.`,
    "app.justNow": () => "baru saja",
    "app.ago": ({ amount }) => `${amount} lalu`,
    "app.setupFailed": ({ reason }) => `Tidak ada lagi yang disimpan: ${reason}`,
    // Setup: first run, /login and /model.
    "setup.chooseProvider": () => "Jawaban diambil dari mana?",
    "setup.chooseLogin": () => "Hubungkan yang mana?",
    "setup.chooseModel": () => "Model yang mana?",
    "setup.chooseReasoning": () => "Seberapa keras model bernalar?",
    "setup.about.chatgpt": () => "masuk dengan akun ChatGPT dan pakai paket Anda",
    "setup.about.openai": () => "API key dari platform.openai.com",
    "setup.about.anthropic": () => "API key dari console.anthropic.com",
    "setup.about.google": () => "API key dari aistudio.google.com",
    "setup.about.deepseek": () => "API key dari platform.deepseek.com",
    "setup.about.openrouter": () => "key dari openrouter.ai",
    "setup.about.openai-compatible": () => "vLLM, Ollama, atau server apa pun dengan API gaya OpenAI",
    "setup.about.tauric": () => `${KEY_PURPOSE}, dengan satu key`,
    "setup.ready": () => "siap",
    "setup.signedIn": () => "sudah masuk",
    "setup.current": () => "saat ini",
    "setup.default": () => "bawaan",
    "setup.fast": () => "cepat",
    "setup.recommended": () => "disarankan",
    "setup.connect": () => "Hubungkan",
    "setup.context": ({ tokens: count }) => `konteks ${tokens(count)}`,
    "setup.cost": ({ input, output }) => `$${input}/$${output} per juta token`,
    "setup.levels": ({ least, most }) =>
      least === most ? `reasoning ${least}` : `reasoning ${least} sampai ${most}`,
    "setup.providerDefault": () => "bawaan",
    "setup.keyFor": ({ provider }) => `API key ${provider} (hanya disimpan di komputer ini)`,
    "setup.keyInEnv": ({ variable }) => `${variable} sudah diatur. Pakai itu?`,
    "setup.keyStored": () => "Ada key yang tersimpan. Pakai itu?",
    "setup.useIt": () => "Pakai",
    "setup.enterAnother": () => "Masukkan yang lain",
    "setup.tauricKey": () => `Tempel Tauric API key Anda untuk ${KEY_PURPOSE}. ${getOne()}`,
    "setup.skipHint": () => "enter untuk lewati | esc kembali",
    "setup.serverAddress": () => "Alamat server, misalnya http://localhost:8000/v1",
    "setup.intro": ({ title }) => `${title}: pilih sumber jawaban. Esc mundur satu langkah; Ctrl+C keluar.`,
    "setup.left": ({ app }) =>
      `Setup ditinggalkan. Yang sudah disimpan tetap ada; jalankan ${app} untuk melanjutkan.`,
    "setup.keyNotSaved": ({ reason }) => `Key tidak disimpan: ${reason}`,
    "setup.signedInAs": ({ email }) => `Masuk ke ChatGPT sebagai ${email}.`,
    "setup.answered": ({ title, answer }) => `${title} ${answer}`,
    "setup.serverAddressAgain": ({ problem }) => `Alamat itu tidak bisa dipakai: ${problem}`,
    "setup.serverModel": () => "Model, sesuai nama di server",
    "setup.serverKey": () => "API key server, kalau dibutuhkan",
    "setup.connected": ({ provider }) => `${provider} terhubung. /model untuk memakainya.`,
    "setup.serverNamedElsewhere": ({ variable }) =>
      `Server disimpan untuk session baru, tetapi ${variable} menyebut alamat lain: session ini tetap memakai modelnya.`,
    "setup.serverSaved": ({ model }) =>
      `Server disimpan. Memakai ${model} mulai pertanyaan berikutnya, di session ini dan session baru.`,
    "setup.looksLikeKey": () => "Itu terlihat seperti key; key ditanyakan setelah alamat dan model.",
    "setup.tauricSaved": () =>
      "Tauric terhubung. Datanya dipakai mulai pertanyaan berikutnya; /model untuk beralih ke modelnya.",
    "setup.signInElsewhere": ({ app }) => `Masuk dari terminal dengan: ${app} login chatgpt`,
    "setup.modelNamedElsewhere": ({ where }) =>
      `${where} menentukan model untuk session baru selama masih diatur.`,
    "setup.modelSaved": ({ model }) =>
      `Memakai ${model} mulai pertanyaan berikutnya, di session ini dan session baru.`,
    "form.pickHint": ({ separator, filter, deletes, esc }) =>
      [
        "atas/bawah pilih",
        ...(filter ? ["ketik untuk menyaring"] : []),
        "enter pilih",
        ...(deletes ? ["ctrl+d hapus"] : []),
        `esc ${esc}`,
      ].join(separator),
    "form.filtering": ({ query, separator, esc }) =>
      [`cocok dengan "${query}"`, "enter pilih", `esc ${esc}`].join(separator),
    "form.fieldHint": ({ separator }) => ["enter lanjut", "esc kembali"].join(separator),
    "form.questionHint": ({ count, separator, esc }) =>
      [
        "atas/bawah pilih",
        count > 1 ? `1-${count} pilih` : "1 pilih",
        "ketik di baris terakhir",
        "enter pilih",
        `esc ${esc}`,
      ].join(separator),
    "ask.own": () => "Ketik sesuatu…",
    "form.noMatch": ({ query }) => `tidak ada yang cocok dengan "${query}"`,
    "app.syncState": ({ state }) =>
      ({
        unset: "belum diatur",
        on: "aktif",
        onWithoutKey: "aktif, tetapi tanpa Tauric API key",
        off: "mati",
      })[state],
    "app.search": ({ query }) => `cari pertanyaan sebelumnya: ${query}`,
    "app.searchNone": ({ query }) => `cari pertanyaan sebelumnya: ${query} (tidak ada yang cocok)`,
    "app.historyUnsaved": ({ reason }) => `Pertanyaan sebelumnya tidak bisa disimpan: ${reason}`,
    "app.queued": ({ text }) => `Antre: ${text}`,
    "app.queuedMore": ({ count }) => `+${count} lagi dalam antrean`,
    "app.queuePaused": () => "Antrean dijeda: Enter mengirim berikutnya, Atas menariknya kembali",
    "app.dataTauric": () => "Tauric Research",
    "app.dataYahoo": () => "hanya harga Yahoo",
    "app.interrupted": () => "Pertanyaan ini tidak selesai: session berakhir saat sedang berjalan.",
    "app.stoppedUnexpectedly": ({ reason }) => `Run berhenti tanpa diduga: ${reason}`,
    "app.stoppedAtLimit": ({ cap }) => `berhenti di batas ${CAP_WORDS[cap] ?? cap}`,
    "app.stopping": () => "Menghentikan…",
    "app.escToStop": () => "esc untuk berhenti",
    "app.phaseThinking": () => "Berpikir…",
    "app.thinkingHeader": () => "Berpikir",
    "app.thoughtFor": ({ durationMs }) => `Berpikir selama ${duration(durationMs)}`,
    "app.phaseFetching": () => "Mengambil data…",
    "app.phaseWriting": () => "Menulis…",
    "app.phaseWorking": () => "Bekerja…",
    "app.phaseSummarizing": () => "Meringkas giliran sebelumnya…",
    "app.phaseReconnecting": () => "Menyambung ulang…",
    "app.retryOf": ({ attempt, of }) => `percobaan ulang ${attempt} dari ${of}`,
    "app.thinkingLong": ({ seconds }) =>
      seconds >= 45
        ? "berpikir sangat dalam"
        : seconds >= 30
          ? "berpikir lebih lama"
          : seconds >= 20
            ? "masih berpikir lebih jauh"
            : "masih berpikir",
    "app.linesAbove": ({ count }) => `… ${count} baris di atas`,
    "app.toolCount": ({ count }) => plural(count, "tool"),
    "app.fetched": ({ count, sources = [] }) =>
      sources.length
        ? `Mengambil ${count} dari ${
            sources.length === 1 ? sources[0] : `${sources.slice(0, -1).join(", ")} dan ${sources.at(-1)}`
          }`
        : `Mengambil ${count} dataset`,
    "app.failedCount": ({ count }) => `${count} gagal`,
    "app.exported": ({ path, what }) => `${what === "report" ? "Laporan" : "Transkrip"} disimpan ke ${path}.`,
    "app.exportFailed": ({ path, reason, what }) =>
      `Tidak bisa menulis ${what === "report" ? "laporan" : "transkrip"} ke ${path} (${reason}).`,
    "app.uncovered": ({ count }) =>
      `${count} karakter (dalam aksara seperti Mandarin) tidak punya font tertanam dan tampil sebagai kotak kosong.`,
    "app.noReport": () => "Belum ada jawaban untuk diekspor: laporan dibuat dari jawaban terakhir.",
    "app.exportWhat": () => "Ekspor apa?",
    "app.exportPdf": () => "Laporan PDF",
    "app.exportPdfNote": () => "jawaban terakhir, disusun sebagai laporan",
    "app.exportMd": () => "Markdown",
    "app.exportMdNote": () => "seluruh transkrip",
    "app.exportBoth": () => "Keduanya",
    "app.exportBothNote": () => "laporan dan transkrip, sebagai dua file",
    "app.exportNoAnswer": () => "belum ada jawaban",
    "app.exportWhere": () => "Simpan ke",
    "app.exportWhereBoth": () => "Simpan ke (.pdf dan .md ditambahkan)",
    "app.exportWhereHint": ({ separator }) => ["enter simpan", "esc kembali"].join(separator),
    "app.noAnswerToCopy": () => "Belum ada jawaban untuk disalin.",
    "app.copied": () => "Jawaban terakhir disalin.",
    "app.copiedThroughTerminal": () =>
      "Jawaban terakhir disalin lewat terminal (terminal harus mengizinkan program mengatur clipboard).",
    "app.copyTooLong": () =>
      "Jawaban terakhir terlalu panjang untuk disalin lewat terminal: /export md menulisnya ke file.",
    "app.copyUnsupported": () =>
      "Terminal ini tidak mengizinkan program mengatur clipboard: /export md menulis jawabannya ke file.",
    "app.agentsRunning": ({ count }) => `Menjalankan ${count} agent`,
    "app.agentsFinished": ({ count }) => `${count} agent selesai`,
    "app.agentsStopped": ({ count }) => `${count} agent berhenti`,
    "app.agentStopped": () => "berhenti",
    "app.someTool": () => "tool",
    "app.reportWritten": () => "laporan ditulis",
    "app.moreRunning": ({ count }) => `  +${count} lagi berjalan`,
    "app.tokens": ({ count }) => `${tokens(count)} token`,
    "app.worked": ({ durationMs }) => `Bekerja selama ${duration(durationMs)}`,
    "app.tokensIn": ({ count }) => `${tokens(count)} masuk`,
    "app.tokensOut": ({ count }) => `${tokens(count)} keluar`,
    "app.planCount": ({ done, total }) => `rencana ${done}/${total}`,
    "app.planHeading": () => "Rencana",
    "app.planDone": ({ done, total }) => `${done} dari ${total} selesai`,
    "app.planMore": ({ count }) => `dan ${count} lagi`,
    "app.stopped": () => "Dihentikan.",

    // Runs
    "run.cap": ({ cap }) =>
      `Batas ${CAP_WORDS[cap]} tercapai, jadi jawaban ditulis dari yang sudah terkumpul.`,
    "run.answerCutAtLimit": () => "Jawaban terpotong di batas waktu; isinya sampai yang sempat ditulis.",
    "run.tooMuchContext": () =>
      "Pertanyaan ini butuh konteks lebih besar dari kemampuan model; persempit pertanyaan atau mulai session baru.",
    "run.olderResultsSetAside": () =>
      "Hasil data yang lebih lama disisihkan agar muat di konteks model; model bisa mengambilnya lagi.",
    "run.declined": () => "Model menolak menjawab.",
    "run.stepError": () => "Model mengakhiri langkahnya dengan error.",
    "run.answerCut": () => "Jawaban terpotong di batas keluaran model.",
    "run.retrying": ({ reason }) => `Model tidak menjawab (${reason}); mencoba lagi.`,
    "run.cancelled": () => "Dibatalkan.",
    "model.streamUnfinished": () => "aliran data berakhir tanpa penutup",
    "signin.yourAccount": () => "akun ChatGPT Anda",
    "limits.notSettings": ({ path }) => `limits.${path}: pengaturan untuk satu run, misalnya { "steps": 10 }`,
    "limits.notALimit": ({ path }) => `limits.${path}: bukan batas (steps, tokens, atau time)`,
    "limits.invalid": ({ path, reason }) => `limits.${path}: ${reason}`,
    "limits.byAgent": () => "limits.agents: pengaturan per nama agent",
    "limits.mainUnderQuestion": () => "limits.agents.main: atur batas agent utama di bawah question",
    "limits.notAnAgent": ({ name }) => `limits.agents.${name}: bukan nama agent`,
    "app.catalogBuiltIn": () => "Bawaan",
    "app.catalogBuiltInAside": () => "bawaan",
    "app.catalogUser": () => "Milik Anda",
    "app.catalogDescription": ({ kind, name, description }) =>
      (kind === "agent" ? AGENT_DESCRIPTIONS : SKILL_DESCRIPTIONS)[name] ?? description,
    "app.catalogUnavailable": () => "tidak tersedia di session ini",
    "app.catalogNone": ({ kind, name }) =>
      `Tidak ada ${kind} bernama ${name}: /${kind}s menampilkan daftarnya.`,
    "app.catalogOne": ({ kind }) => `/${kind}s <name> menampilkan satu secara lengkap.`,
    "app.helpCommands": () => "Perintah",
    "app.helpKeys": () => "Tombol",
    "agentFiles.skipped": ({ path, problem }) => `${path} tidak dipakai: ${problem}`,
    "agentFiles.warning": ({ path, problem }) => `${path}: ${problem}`,
    "agentFiles.shadows": ({ path, name, other }) =>
      `${path} dipakai untuk ${name} menggantikan ${other === "built-in" ? "yang bawaan" : other}`,
    "agentFiles.modelReserved": ({ path }) => `${path}: model diabaikan; agent berjalan dengan model session`,
    "limits.noSuchAgent": ({ name, agents }) =>
      `limits.agents.${name}: agent itu tidak ada (agent: ${agents})`,
    "limits.notAnOutputLimit": ({ field }) =>
      `limits.output.${field}: bukan batas (stepTokens atau finalTokens)`,
    "limits.flagShape": ({ flag }) => `--limit ${flag}: tulis sebagai key=value, misalnya question.time=20m`,
    "limits.flagUnknown": ({ flag }) => `--limit ${flag}: bukan batas`,
    "run.failed": () => "Run gagal.",
    "run.noReportCut": () => "agent berakhir tanpa menulis laporan (jawabannya terpotong di batas keluaran)",
    "run.noReportTime": () =>
      "agent berakhir tanpa menulis laporan (batas waktunya tidak menyisakan waktu untuk menulis)",
    "run.noReportEmpty": () => "agent berakhir tanpa menulis laporan (jawabannya kosong)",
    "run.noReason": () => "tidak ada alasan yang diberikan",
    "answer.sources": () => "Sumber:",
    "run.busy": () => "sudah ada giliran yang berjalan di session ini",
    "run.timeTooShort": () =>
      "Batas waktu terlalu singkat untuk menulis jawaban. Atur yang lebih lama, misalnya --limit question.time=5m.",
    "run.timeTooShortThinking": () =>
      "Batas waktu terlalu singkat untuk menulis jawaban. Atur yang lebih lama, misalnya --limit question.time=5m, atau atur providers.openai-compatible.thinking agar jawaban bisa melewati tahap berpikir.",
    "run.decisionNotSaved": ({ reason }) => `Keputusan tidak bisa disimpan (${reason}).`,
    "run.summaryFailed": ({ reason }) =>
      `Giliran sebelumnya tidak bisa diringkas (${reason}); hasil lama disisihkan sebagai gantinya.`,
    "run.summarized": ({ turns, kept }) =>
      `${turns} giliran sebelumnya diringkas agar muat di konteks model${kept ? "; giliran terakhir tetap utuh" : ""}.`,

    // Model setup
    "model.keyRefused": ({ provider, url, said }) =>
      `${provider} menolak key (${said}). Simpan key baru dengan /login. Dapatkan di ${url}`,
    "model.noCredit": ({ provider, said }) =>
      `${provider} menyatakan akun tidak punya kredit lagi (${said}). Tambah kredit di ${provider}, lalu tanya lagi.`,
    "model.creditsSpent": ({ resets }) =>
      `Kredit Tauric AI Anda untuk hari ini sudah habis${resets ? `; direset pada ${resets}` : ""}.`,
    "model.windowAssumedPlan": ({ tokens }) =>
      `Context window model paket tidak dilaporkan, jadi dianggap ${tokens} token; atur providers.chatgpt.contextWindow di config untuk memakai lebih.`,
    "model.windowAssumed": ({ tokens, provider }) =>
      `Context window model tidak diketahui, jadi dianggap ${tokens} token; atur providers.${provider}.contextWindow di config untuk memakai lebih.`,

    // Sessions
    "session.switchFailed": ({ reason }) =>
      `Model tidak bisa diganti (${reason}); session tetap memakai model sebelumnya.`,
    "session.unsaved": ({ reason }) =>
      `Session ini tidak bisa disimpan (${reason}); berlanjut tanpa disimpan.`,
    "session.payloadNotKept": ({ reason }) =>
      `Data sebuah hasil tidak bisa disimpan di komputer ini (${reason}); session menyimpan pratinjaunya.`,
    "session.noLongerSaved": ({ reason }) =>
      `Session ini tidak bisa disimpan lagi (${reason}); berlanjut tanpa disimpan.`,
    "session.badId": ({ id }) => `"${id}" bukan id session`,
    "session.missing": ({ id }) => `Tidak ada session ${id}.`,
    "session.repaired": ({ id }) => `Bagian akhir session ${id} terpotong karena crash; sudah diperbaiki.`,
    "session.damaged": ({ id, line }) => `Session ${id} rusak di baris ${line} dan tidak bisa dilanjutkan.`,
    "session.lockStuck": ({ id, path }) =>
      `Session ${id} tertinggal terkunci oleh proses yang sudah berhenti; hapus ${path} untuk membukanya.`,
    "session.openElsewhere": ({ id, pid }) =>
      `Session ${id} sedang terbuka di terminal lain (proses ${pid}).`,
    "session.openOnHost": ({ id, host, pid, path }) =>
      `Session ${id} sedang terbuka di ${host} (proses ${pid}); kalau tidak, hapus ${path} untuk membukanya di sini.`,
    "session.lockUnreadable": ({ id, path }) =>
      `Session ${id} dikunci oleh ${path}, yang tidak bisa dibaca; kalau tidak ada terminal yang membukanya, hapus file itu.`,

    // Session sync while running
    "sync.stoppedKey": ({ reason }) => `Sync session berhenti: Tauric menolak key (${reason}).`,
    "sync.stoppedQuota": ({ reason }) => `Sync session berhenti: kuota Tauric habis (${reason}).`,
    "sync.storageFull": ({ remainingBytes }) =>
      `Sync session berhenti: penyimpanan Tauric Anda penuh${remainingBytes !== undefined ? ` (sisa ${formatBytes(remainingBytes)})` : ""}. Session yang sudah tersalin tetap ada; menghapus yang lama memberi ruang.`,
    "sync.copyFailed": ({ reason }) =>
      `Session tidak bisa disalin dari akun Tauric Anda (${reason}). Tidak ada yang disimpan; coba lagi.`,
    "sync.copyNotThis": ({ id }) =>
      `Salinan session ${id} di akun Tauric Anda tidak diawali sama seperti session itu. Tidak ada yang disimpan.`,
    "sync.deleteUnconfirmed": ({ id, reason }) =>
      `Session ${id} tidak ada di komputer ini, dan akun Tauric Anda tidak bisa ditanyai (${reason}). Tidak ada yang dihapus.`,
    "sync.listFailed": ({ reason }) =>
      `Session di akun Tauric Anda tidak bisa ditampilkan (${reason}); ini yang ada di komputer ini.`,
    "sync.copyIncomplete": ({ id, got, size }) =>
      `Session ${id} tidak bisa disalin dari akun Tauric Anda: hanya ${got} dari ${size} byte yang kembali. Tidak ada yang disimpan; coba lagi.`,
    "sync.copyDamaged": ({ id, line }) =>
      `Session ${id} di akun Tauric Anda tidak bisa dibaca versi ini (${line ? `baris ${line}` : "baris terakhirnya tidak lengkap"}). Tidak ada yang disimpan.`,
    "sync.paused": ({ reason }) =>
      `Sync dijeda untuk session ini: salinan di Tauric berbeda dari file ini (${reason}). Keduanya disimpan.`,
    "sync.refused": ({ reason }) => `Sync session berhenti: Tauric menolak permintaan (${reason}).`,
    "sync.unreachable": ({ reason }) =>
      `Sync session tidak bisa menghubungi Tauric; akan dicoba lagi setelah jawaban berikutnya (${reason}).`,
    "sync.lineTooLarge": () =>
      "Sync session berhenti: satu baris session ini lebih besar dari batas satu unggahan.",
    "sync.turnedOff": () => "Sync session berhenti: sync dimatikan.",
    "sync.notOffered": ({ app }) =>
      `Sync session mati untuk saat ini: akun Tauric Anda tidak menyimpan session ${app}, jadi tidak ada yang disalin.`,

    // ChatGPT sign-in
    "signin.hint": ({ app }) => `Belum masuk ke ChatGPT; jalankan \`${app} login chatgpt\`.`,
    "signin.renewFailedNow": () => "OpenAI tidak bisa memperbarui login ChatGPT Anda barusan; coba lagi.",
    "signin.renewFailedRecently": () =>
      "OpenAI tidak bisa memperbarui login ChatGPT Anda tadi; coba lagi dalam satu menit.",
    "signin.cannotRenew": ({ hint }) => `Login ChatGPT Anda tidak bisa diperbarui. ${hint}`,
    "signin.renewTask": () => "memperbarui login ChatGPT Anda",
    "signin.signInTask": () => "memasukkan Anda ke ChatGPT",
    "signin.modelsTask": () => "menampilkan model paket",
    "signin.signInAgainAction": ({ app }) => `jalankan \`${app} login chatgpt\` lagi`,
    "signin.signInAgain": () => "masuk lagi",
    "signin.renewUnreadable": ({ app }) =>
      `Jawaban OpenAI untuk memperbarui login ChatGPT Anda tidak bisa dibaca; jalankan \`${app} login chatgpt\` lagi.`,
    "signin.otherAccountRenewed": () => "Login ChatGPT yang diperbarui milik akun lain.",
    "signin.cancelled": () => "Login dibatalkan.",
    "signin.timedOut": ({ app }) =>
      `Login dengan ChatGPT kehabisan waktu; jalankan \`${app} login chatgpt\` lagi.`,
    "signin.returnToTerminal": ({ product }) =>
      `Kembali ke terminal untuk menyelesaikan login ke ${product}.`,
    "signin.openAddress": () =>
      "Lanjutkan dengan ChatGPT: buka alamat ini dan masuk dengan paket ChatGPT Anda:",
    "signin.pasteIfNeeded": () =>
      "Kalau browser tidak bisa menjangkau mesin ini, tempel di sini alamat tempat browser berakhir.",
    "signin.notThatAddress": () => "Itu bukan alamat akhir login ini; tempel alamat lengkapnya.",
    "signin.cannotListen": ({ reason }) =>
      `Login dengan ChatGPT perlu mendengarkan di mesin ini, dan tidak bisa (${reason}).`,
    "signin.notCompleted": ({ code }) => `Login ChatGPT tidak selesai${code ? ` (${code})` : ""}.`,
    "signin.notRegistered": ({ app, product }) =>
      `Login ChatGPT tidak mendaftarkan ${product}; jalankan \`${app} logout chatgpt\`, lalu masuk lagi.`,
    "signin.otherAccount": ({ email, app }) =>
      `Mesin ini masuk sebagai ${email ?? "akun lain"}; jalankan \`${app} logout chatgpt\` dulu.`,
    "signin.planDenied": ({ product }) =>
      `ChatGPT tidak mengizinkan ${product} memakai paket Anda; masuk lagi dan setujui pemakaian paket.`,
    "signin.planNotAllowed": ({ app, product }) =>
      `ChatGPT belum mengizinkan ${product} memakai paket Anda; jalankan \`${app} login chatgpt\` dan setujui pemakaian paket.`,
    "signin.modelsUnlisted": ({ status }) => `OpenAI tidak menampilkan model paket (HTTP ${status}).`,
    "signin.cannotCheck": () => "Tidak bisa menghubungi OpenAI untuk memeriksa login; coba lagi.",
    "signin.tokenUnverified": () =>
      "Login ChatGPT mengembalikan id token yang tidak bisa diverifikasi key OpenAI.",
    "signin.tokenMismatch": () => "Login ChatGPT mengembalikan id token yang tidak cocok dengan login ini.",
    "signin.unreachable": ({ task }) => `Tidak bisa menghubungi OpenAI untuk ${task}; coba lagi.`,
    "signin.busy": ({ task, code }) => `OpenAI tidak bisa ${task} sekarang (${code}); coba lagi.`,
    "signin.refused": ({ task, code, action }) => `OpenAI tidak ${task} (${code}); ${action}.`,
    "signin.unreadable": ({ task }) => `Jawaban OpenAI tidak bisa dibaca saat diminta ${task}; coba lagi.`,
    "signin.lockStuck": ({ path }) =>
      `Login ChatGPT tertinggal terkunci oleh proses yang sudah berhenti; hapus ${path} lalu coba lagi.`,
    "signin.lockBusy": ({ product }) => `Proses ${product} lain sedang memperbarui login ChatGPT; coba lagi.`,
    "model.stalled": ({ durationMs }) =>
      `Model tidak mengirim apa pun selama ${duration(durationMs)}; permintaan dihentikan.`,
    "model.usageLimit": () =>
      "Batas pemakaian paket ChatGPT tercapai; coba lagi nanti atau pakai model lain.",

    // Settings and private files
    "config.emptyVariable": ({ name }) => `${name} diatur tetapi kosong; hapus atau beri nilai`,
    "config.keyTooShort": ({ name }) => `${name} terlalu pendek untuk sebuah key`,
    "config.keyOneLine": () => "key adalah satu baris yang tidak kosong",
    "config.badModel": ({ where, problem }) => `${where}: ${problem}`,
    "config.modelForm": ({ providers }) =>
      `model ditulis sebagai provider/id, dengan provider salah satu dari ${providers}`,
    "config.unknownProvider": ({ providers }) => `provider model bukan salah satu dari ${providers}`,
    "config.unknownProviderBlock": ({ path, providers }) =>
      `${path}: providers berisi blok untuk provider yang bukan salah satu dari ${providers}`,
    "session.routeUnusable": ({ was, reason, now }) =>
      `session berjalan di ${was}, yang tidak bisa dipakai sekarang${reason ? ` (${reason})` : ""}${now ? `; dilanjutkan di ${now}` : ""}`,
    "session.signedOut": ({ app }) => `belum masuk ke ChatGPT: ${app} login chatgpt`,
    "session.changedWhileOpening": () => "session berubah saat sedang dibuka; buka lagi",
    "config.noKey": ({ provider, vars, app }) =>
      `model ${keyLabel(provider)} butuh API key: atur ${vars}, atau simpan dengan ${app} key ${provider}`,
    "config.badReasoning": ({ where, levels }) => `${where}: reasoning harus salah satu dari ${levels}`,
    "config.keyForOtherServer": ({ endpoint, app }) =>
      `key server yang tersimpan dibuat untuk ${endpoint || "server lain"}, jadi tidak dikirim ke server ini: simpan key server ini dengan ${app} key model`,
    "config.serverFirst": ({ var: name }) =>
      `atur alamat server dulu (providers.openai-compatible.baseURL di config, atau ${name}); key-nya disimpan untuk server itu`,
    "config.noBaseUrl": ({ var: name }) =>
      `model kompatibel OpenAI butuh base URL server: atur providers.openai-compatible.baseURL di config, atau ${name}`,
    "config.invalidProviders": ({ path }) => `${path}: providers tidak valid`,
    "config.invalidProvider": ({ path, provider }) => `${path}: providers.${provider} tidak valid`,
    "config.invalidProviderField": ({ path, provider, field }) =>
      `${path}: providers.${provider}.${field} tidak valid`,
    "config.badBaseUrl": ({ problem }) => `base URL model ${problem}`,
    "config.notAUrl": () => "bukan URL",
    "config.urlScheme": () => "harus diawali http:// atau https://",
    "config.urlCredentials": () => "tidak boleh memuat kredensial; atur key model sebagai gantinya",
    "config.badSync": ({ where }) => `sync harus "on" atau "off" (${where}); sync tetap mati`,
    "config.keyLength": ({ min }) => `key minimal ${min} karakter`,
    "config.fixFirst": ({ path }) => `${path} tidak valid; perbaiki atau hapus dulu`,
    "config.notObjectFixFirst": ({ path }) => `${path} bukan objek JSON; perbaiki atau hapus dulu`,
    "config.unreadable": ({ path }) => `${path} tidak bisa dibaca`,
    "config.notObject": ({ path }) => `${path} bukan objek JSON`,
    "config.invalidModel": ({ path }) => `${path}: model tidak valid`,
    "config.keysUnused": ({ reason }) => `${reason}; key di dalamnya tidak dipakai`,
    "config.credentialsNotObject": ({ path }) => `${path} bukan objek JSON; key di dalamnya tidak dipakai`,
    "config.unusableKey": ({ path, field }) => `${path}: key ${field} tidak bisa dipakai`,
    "config.homeNotAbsolute": ({ variable }) => `${variable} harus berupa path absolut`,
    "file.symlink": ({ path }) => `${path} adalah symbolic link`,
    "file.notRegular": ({ path }) => `${path} bukan file biasa`,
    "file.otherOwner": ({ path }) => `${path} milik user lain`,
    "file.tooOpen": ({ path }) => `${path} bisa dibaca atau diubah orang lain (jalankan chmod 600)`,
    "file.notDirectory": ({ path }) => `${path} bukan direktori`,
    "file.damaged": ({ path, line }) => `${path} rusak di baris ${line}`,

    // Data
    "data.signUp": ({ app }) =>
      `Tauric API key untuk ${KEY_PURPOSE} membuka filing, laporan keuangan, berita, dan lainnya. Tambahkan dengan \`${app} key tauric\` atau TAURIC_API_KEY. ${getOne()}`,

    // Tool summaries in the transcript
    "tool.skill": ({ name }) => `skill ${name}`,
    "tool.plan": ({ count }) => `rencana: ${count} langkah`,
    "tool.asked": ({ count }) => `mengajukan ${count} pertanyaan`,
    "tool.noteSaved": () => "catatan disimpan",
    "tool.decision": ({ rating, instrument }) => `keputusan ${rating} ${instrument}`,
    "tool.recalled": ({ entries }) => `${entries} catatan lalu`,
    "tool.notRun": () => "tidak dijalankan (terlalu banyak panggilan dalam satu langkah)",
    "tool.quoteClose": ({ date }) => `(penutupan ${date})`,
    "tool.bars": ({ count, through, interval = "daily" }) =>
      `${count} bar ${{ daily: "harian", weekly: "mingguan", monthly: "bulanan" }[interval] ?? interval} sampai ${through}`,
    "tool.rates": ({ count, through }) => `${count} suku bunga acuan sampai ${through}`,
    "tool.market": ({ count }) => (count === undefined ? "ringkasan" : `${count} baris`),
    "tool.instruments": ({ count }) => `${count} instrumen`,
    "tool.statement": ({ count }) => `${count} periode`,
    "tool.filings": ({ count }) => `${count} filing`,
    "tool.section": ({ state }) => `tidak ada teks (${state})`,
    "tool.sectionPart": ({ chars }) => `${chars.toLocaleString("id-ID")} karakter`,
    "tool.articles": ({ count, more }) => `${count} artikel${more ? " (masih ada lagi)" : ""}`,
    "tool.profile": ({ sector }) => sector ?? "profil",
    "tool.corporateActions": ({ count }) => `${count} aksi korporasi`,
    "tool.comps": ({ count }) => `${count} pesaing dibandingkan`,
    "tool.tauricView": ({ written }) => `Sintesis Tauric AI${written ? `, ditulis ${written}` : ""}`,
    "tool.estimates": () => "konsensus dan kalender",
    "tool.holders": ({ count, quarter }) => `${count} pemegang, kuartal yang berakhir ${quarter}`,
    "tool.insider": ({ count, more }) => `${count} transaksi${more ? " (masih ada lagi)" : ""}`,
    "tool.technicals": ({ through }) => `sampai ${through}`,
    "tool.seriesCandidates": ({ count }) => `${count} kandidat seri`,
    "tool.seriesEmpty": () => "tidak ada periode",
    "tool.series": ({ count, latest }) => `${count} periode sampai ${latest}`,
    "tool.markets": ({ count }) => (count ? `${count} market terbuka` : "tidak ada market terbuka"),

    "source.asOf": ({ date }) => `per ${date}`,
    "source.agentReport": ({ n, agent }) => `[${n}] laporan ${agent}`,

    // Slash commands and keys, as /help and the command menu list them
    "command.help": () => "perintah dan tombol",
    "command.status": () => "model, data, sync, dan session",
    "command.new": () => "mulai session baru",
    "command.resume": () => "lanjutkan session sebelumnya, di sini atau di akun Tauric Anda",
    "command.model": () => "pilih model untuk session ini dan session baru",
    "command.login": () => "hubungkan provider, atau tambahkan Tauric API key",
    "command.agents": () => "agent yang bisa ditanya agent utama",
    "command.skills": () => "skill yang bisa dimuat agent utama",
    "command.export": () =>
      "simpan jawaban terakhir sebagai laporan PDF, transkrip sebagai Markdown, atau keduanya",
    "command.copy": () => "salin jawaban terakhir ke clipboard",
    "command.changelog": () => "apa yang berubah di versi ini",
    "command.exit": () => "keluar",
    "key.enter": () => "kirim; saat input kosong, kirim pertanyaan berikutnya di antrean",
    "key.newLine": () => "baris baru; juga Alt+Enter, Ctrl+J, atau \\ lalu Enter",
    "key.history": () => "pertanyaan sebelumnya",
    "key.search": () => "cari pertanyaan sebelumnya",
    "key.mode": () =>
      "ganti mode: auto (agent menentukan cara kerjanya) atau plan (agent mengusulkan rencana dulu)",
    "key.esc": () => "hentikan jawaban, atau tutup menu",
    "key.ctrlC": () => "kosongkan input, hentikan jawaban, atau keluar",
    "key.ctrlD": () => "keluar (saat input kosong)",
  };
}
