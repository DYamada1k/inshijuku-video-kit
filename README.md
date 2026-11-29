# 院試塾の動画制作キット

ChatGPT・Claudeと台本を作り、人間が承認した版を別の実行で動画にする。初期テンプレートは院試塾向けの横1080p・24fps・ナレーター1人。導入のあとに3秒OPを挿入する。制作工程は [WORKFLOW.md](WORKFLOW.md)、フォルダの役割は [FOLDER_LAYOUT.md](FOLDER_LAYOUT.md) を参照。

## cloneまたはZIP展開の直後

初期の動作確認環境は Windows。Node.js 24.12以降の24系、FFmpegとffprobe、Google Chrome、日本語フォント、ローカルのVOICEVOXを使用する。FFmpegはlibx264・AAC・libass対応のものをPATHに追加する。Chromeを標準以外の場所に入れた場合は KIT_CHROME に実行ファイルを指定する。

```powershell
npm ci
npm run setup
npm test
```

`npm ci` には初回のライブラリ取得にネット接続が必要。ChromeとFFmpegは環境チェックで検出する。収録時は[VOICEVOX](https://voicevox.hiroshiba.jp/)を起動し、`npm run check` でローカルAPIへの接続を確認する。初期ポートは50021。異なるローカルポートは KIT_VOICEVOX_PORT で指定する。台本の準備と承認テストはVOICEVOXなしで実行できる。

利用する外部仕様（2026年11月30日確認） [Node.jsのTypeScript実行](https://nodejs.org/docs/latest-v24.x/api/typescript.html) · [PuppeteerによるHTMLの描画](https://pptr.dev/api/puppeteer.page.setcontent) · [VOICEVOX Engine API](https://github.com/VOICEVOX/voicevox_engine)

## 1. 台本作成の依頼と停止

AIに「AGENTS.mdとWORKFLOW.mdを読み、テーマ〇〇について院試塾の情報を確認し、台本を作成してください」と依頼する。ClaudeではCLAUDE.mdも入口になる。AIは公式情報を調べ、`prompts/` と `schemas/script.v1.schema.json` に従って台本JSONを用意する。ファイルを操作できないチャットでは、AIが出した台本JSONをREADMEのある環境に持ち込む。

最初は同梱の短いサンプルで試せる。

```powershell
npm run --silent draft -- examples/lab-visit/script.json
```

`work/sample-lab-visit/v001/script.md` をレビューする。台本作成はここで終了する。院試塾の公式情報を取得できない状態の台本には、指定の警告を最初の行に表示する。修正する場合は元の台本JSONから新しい版を作り、もう一度台本を提出する。

## 2. 人間が指定版を承認する

初回は、AIの作業領域外にある人間管理の場所で承認鍵を作る。以下はPowerShellで人間が操作する例。秘密鍵をAIへ渡さず、AIの実行ユーザーから読めない場所・権限で管理する。環境を共有する場合は、秘密鍵を保持する別ユーザーや別の端末で署名する。人間が信頼するスクリプトと公開鍵を選び、制作の検証側でも信頼済み版を使用する。

```powershell
$approvalDir = Join-Path $env:USERPROFILE 'inshijuku-approval'
New-Item -ItemType Directory -Path $approvalDir -Force | Out-Null
npm run approval:keygen -- "$approvalDir\author"
$env:KIT_APPROVER_PRIVATE_KEY = "$approvalDir\author.private.pem"
npm run approval:sign -- sample-lab-visit v001 "$approvalDir\sample-v001.json"
Remove-Item Env:KIT_APPROVER_PRIVATE_KEY
```

端末に出る台本とハッシュを人間が確認し、指示された文字を入力する。署名には動画ID・版・レビュー対象のハッシュが含まれる。署名後に台本や読みを変えたら、新しい版で承認する。別のAIへ渡すものは対象版の作業フォルダ、署名済み承認ファイル、信頼済みの公開鍵への参照。

## 3. 別の依頼で制作する

「承認済み台本 sample-lab-visit v001 で制作を開始してください」と別のチャットまたは実行で依頼する。制作側には公開鍵だけを設定する。

```powershell
$approvalDir = Join-Path $env:USERPROFILE 'inshijuku-approval'
$env:KIT_APPROVER_PUBLIC_KEY = "$approvalDir\author.public.pem"
npm run check
npm run production -- sample-lab-visit v001 "$approvalDir\sample-v001.json"
```

台本と承認を照合してから、VOICEVOXが台詞の文脈で選ぶ読みを照合する。不一致の語は読み上げ用の文字列のみを補正し、再照合する。字幕には台本の表記を使う。制作に使った承認済みの新出語は共通の読み一覧に追加する。既存の読みと食い違う場合は止めて確認する。

納品先は `deliverables/inshi-juku/videos/sample-lab-visit/v001/`。MP4、サムネイル、字幕、全文、タイトル、概要欄、検査結果、ハッシュ一覧が入る。ユーザーが通し視聴し、アップロードと公開を行う。

この版の映像は共通カードと字幕を主体にする。制作の再試行は新しい試行フォルダで同じ承認を照合して行う。納品済みの版を修正する場合は別の版で制作する。

## 初回検証

日本語と空白を含むWindowsフォルダに新しくcloneし、依存の導入、台本提出での停止、取得不能時の警告、未承認・改変済み台本の拒否を確認した。サンプル用の署名とVOICEVOX CORE 0.17.1を使うテスト用ローカルAPIで、11.46秒の1080p動画を出力した。「過去問」は読み上げ用のクエリで「カコモン」、字幕では「過去問」になっている。通常利用のVOICEVOXアプリとの組み合わせと4〜5分の実案件は別途確認する。
