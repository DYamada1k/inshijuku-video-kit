# 院試塾の動画制作フォルダの配布設計

Gitからcloneした場合も、ZIPを展開した場合も、ルートのREADMEから始める。AIへの指示、制作ツール、サンプルを配る。案件の状態は実行時にフォルダ内へ書き出すため、前のチャット履歴がなくても作業を引き継げる。工程と承認条件は [制作ワークフロー](WORKFLOW.md) に従う。

## 配布する構成

```text
inshijuku-video-kit/
├── README.md
├── WORKFLOW.md
├── AGENTS.md
├── CLAUDE.md
├── 台本を確認.cmd
├── .gitignore
├── package.json
├── package-lock.json
├── config/
│   ├── channel.json
│   ├── toolchain.json
│   └── readings.json
├── sources/
│   └── inshijuku-profile.md
├── prompts/
│   ├── plan-and-research.md
│   ├── draft-script.md
│   └── produce-video.md
├── schemas/
│   ├── script.v1.schema.json
│   ├── readings.v1.schema.json
│   └── receipt.v1.schema.json
├── scripts/
│   ├── setup.ts
│   ├── check.ts
│   ├── prepare-review.ts
│   ├── verify-approval.ts
│   ├── review-server.ts
│   ├── review-choice.ts
│   ├── common.ts
│   ├── environment.ts
│   ├── voice.ts
│   ├── render.ts
│   └── verify-video.ts
├── templates/
│   └── practical-guide/
│       ├── opening.html
│       ├── scene.html
│       ├── design.css
│       └── credits.md
├── tests/
│   └── workflow.test.ts
└── examples/
    └── lab-visit/
        ├── request.md
        ├── expected.md
        └── script.json
```

READMEに初回セットアップと実行コマンドを記載する。対象はWindows。ほかのOSは実機で検証してから対応範囲に加える。

### 入口と設定

| ファイル | 役割 |
|---|---|
| `README.md` | 利用者向けの入口。clone・ZIP展開後のセットアップ、環境確認、各段階の依頼文、生成物の場所を案内する。コマンドを実行できないAIに渡す場合も、READMEを先に読ませる |
| `WORKFLOW.md` | 工程、AIが台本提出で終了する条件、人間の承認手順、再開と再承認の条件を定める |
| `AGENTS.md` | ChatGPTやCodexなどに渡す短い入口。READMEとWORKFLOWを参照させる |
| `CLAUDE.md` | Claudeに渡す短い入口。同じREADMEとWORKFLOWを参照させる |
| `台本を確認.cmd` | Windowsでダブルクリックして、人間用の台本確認画面を開く |
| `.gitignore` | 作業状態、音声・映像素材、完成品、ローカル環境情報や秘密情報を履歴から除外する。配布ZIPを作る場合も、配布対象を絞って収録する |
| `package.json` / `package-lock.json` | 実行コマンド、対応ランタイム、依存関係と固定バージョンを管理する。初回準備と通常制作で同じ依存を使う |
| `config/channel.json` | 院試塾のチャンネルID、公式サイトURL、画角、想定尺、ナレーター数、3秒OP、投稿用リンクなどの既定値 |
| `config/toolchain.json` | VOICEVOX、話者、FFmpeg、レンダラー、日本語フォントの対応バージョンと取得・検出方法。ローカルの絶対パスは利用環境で設定する |
| `config/readings.json` | 共通の用語集。各項目は「表記」と「期待する読み」の2つ。制作時に承認済みの新出語を、重複や衝突を確認して追記する |
| `sources/inshijuku-profile.md` | 企画前に読む院試塾のプロフィール。想定視聴者、支援内容、公式に確認できた方針、出典URL、確認日を載せる。案件に必要な情報が欠けていれば公式サイトを調べる |

### 指示・検証・制作

| ファイル | 役割 |
|---|---|
| `prompts/plan-and-research.md` | 院試塾の理解から企画を始める。公式サイトの確認が必要な条件、企画案の項目、根拠の記録方法を指定する |
| `prompts/draft-script.md` | 台詞と画面指示を分けて台本化する。公式情報が得られない場合の警告、読みの差分案、提出後にAIが応答を終える条件を指定する |
| `prompts/produce-video.md` | 承認済み台本を使う単独の制作依頼用。読みの照合、音声と映像の生成、字幕同期、検査・納品の順序を指定する |
| `schemas/script.v1.schema.json` | 制作元の台本JSONを検証する。章・発話・順序、画面指示、参照、チャンネル設定、公式情報の取得状況を定義する |
| `schemas/readings.v1.schema.json` | 表記と期待する読みの2項目を検証する。重複や衝突の判定は読み一覧を更新する処理でも行う |
| `schemas/receipt.v1.schema.json` | 承認記録の形式を検証する。動画ID、台本版、レビュー対象のハッシュ、承認者、日時、決定などを定義する |
| `scripts/setup.ts` / `scripts/check.ts` | 初回準備と環境の事前検査。依存、対応OS、日本語表示、ローカル音声合成などを調べ、不足項目と対処方法を表示する |
| `scripts/prepare-review.ts` | 台本JSONから、人間がコピーできるMarkdownとレビュー対象のファイル一覧を生成。公式情報の取得状況に応じて指定の警告を先頭に出し、保存した版の識別情報を表示する |
| `scripts/review-server.ts` | ローカルの台本確認画面。編集の保存、レビューコメント、表示版の承認を扱う |
| `scripts/verify-approval.ts` / `review-choice.ts` | 最新の提出版を読み出し、レビュー対象と制作時の承認記録の内容を照合する |
| `scripts/common.ts` / `environment.ts` / `voice.ts` | 共通の入力検証、環境・VOICEVOX接続確認、読みの照合と補正、共通読み一覧の更新を行う |
| `scripts/render.ts` | 承認照合を必須とする制作の入口。用語の読みを検証し、音声に合わせて動画と字幕を組み立てる。再試行は新しい試行フォルダを使用する |
| `scripts/verify-video.ts` | 映像・音声が全編デコードできるか、尺、字幕範囲、OP、欠落ファイル、ハッシュを検査して結果を保存する |
| `templates/practical-guide/opening.html` | 導入のあとに挿入する3秒OP |
| `templates/practical-guide/scene.html` / `design.css` | メール例、質問カード、逆算図、訪問メモなどの共通レイアウトと見た目。制作データを入れて画面を作る |
| `templates/practical-guide/credits.md` | 同梱素材の出どころと利用条件、収録に使う話者のクレジットを記録する |
| `examples/lab-visit/request.md` / `script.json` / `expected.md` | 短い架空案件の依頼、台本入力と期待結果。台本停止と承認後の再開を確認できる |
| `tests/workflow.test.ts` | 台本提出での停止、取得失敗時の警告、署名や改変の検査に使う自動テスト |

承認は人間用の実行境界の内側で扱う。ブラウザーの確認画面はループバックだけで待機し、制作プロセスへ台本版の承認を渡す際には内部で使い捨ての署名を生成する。鍵の作成・入力・保存はユーザーの操作に含まれない。

## 制作時に生成されるフォルダ

| 作業場所 | 主なファイルと使い方 |
|---|---|
| `work/<動画ID>/<台本版>/` | `research.json` は出典と取得状況、`script.json` は制作元、`script.md` は人間用、`readings-delta.json` は読みの差分案、`review.json` はレビュー対象の一覧とハッシュ。手で直した台本は新しい版として取り込む |
| `work/current-review.json` | 最近提出されたレビュー対象を示す。修正コメントは、該当する台本版の `feedback.json` に保存する |
| `artifacts/<動画ID>/<制作試行>/` | 合成音声、タイミング、途中映像、読みの照合結果、検証結果など。再試行は新しいフォルダを作る |
| `deliverables/inshi-juku/videos/<動画ID>/<納品版>/` | `video.mp4`、`thumbnail.png`、`captions.srt`、`transcript.txt`、`title.txt`、`description.txt`、`verification.json`、`checksums.sha256`。人間が通し視聴と投稿に使う |

別のAIに渡すときは、配布フォルダに加え、対象案件の台本版一式を渡す。別の実行環境では人間が対象版を承認する。共通の読み一覧を使うときは最新版を引き継ぐ。

## 初回利用の確認手順

1. READMEのセットアップと環境チェックを実行する。
2. サンプルの題材で台本を作り、台本提出で作業が終了することを確認する。情報取得に失敗する試験では、台本の1行目に指定警告が出ることも確認する。
3. 未承認の動画制作が停止することを確認し、人間が指定版を承認してから、別の実行で制作を始める。
4. 生成した短い動画と納品ファイルを開いて確認する。cloneとZIP展開の両方で同じ結果を確認する。
