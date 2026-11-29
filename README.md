# 院試塾の動画制作キット

ChatGPT・Claudeと台本を作り、人間が承認した版を別の実行で動画にする。標準は院試塾向けの約8分、横1080p・24fps・ナレーター1人。導入のあとに3秒OPを挿入する。制作工程は [WORKFLOW.md](WORKFLOW.md)、フォルダの役割は [FOLDER_LAYOUT.md](FOLDER_LAYOUT.md) を参照。

## cloneまたはZIP展開の直後

初期の動作確認環境は Windows。Node.js 24.12以降の24系、FFmpegとffprobe、Google Chrome、日本語フォント、ローカルのVOICEVOXを使用する。FFmpegはlibx264・AAC・libass対応のものをPATHに追加する。Chromeを標準以外の場所に入れた場合は KIT_CHROME に実行ファイルを指定する。

```powershell
npm ci
npm run setup
npm test
npm run approval:setup
```

`npm ci` は固定したnpmライブラリ（Ajv、Puppeteer Coreなど）を導入する。初回取得にはネット接続が必要。Node.js、Chrome、FFmpeg（ffprobeを含む）、日本語フォント、VOICEVOXはシステム側で用意する。`npm run setup` はそのうちVOICEVOXを除く制作環境を確認する。収録時は[VOICEVOX](https://voicevox.hiroshiba.jp/)を起動し、`npm run check` でローカルAPIへの接続を確認する。初期ポートは50021。異なるローカルポートは KIT_VOICEVOX_PORT で指定する。

`npm run approval:setup` は初回だけ人間が実行する。既定の鍵の場所はユーザーのホームディレクトリにある `inshijuku-approval`。別の人間管理フォルダを使う場合は、初回に KIT_APPROVAL_HOME を設定する。秘密鍵をAIへ渡さず、AIの実行ユーザーからアクセスできない場所・権限で管理する。環境を共有する場合は、秘密鍵を保持する別ユーザーや別の端末で署名する。

利用する外部仕様（2026年11月30日確認） [Node.jsのTypeScript実行](https://nodejs.org/docs/latest-v24.x/api/typescript.html) · [PuppeteerによるHTMLの描画](https://pptr.dev/api/puppeteer.page.setcontent) · [VOICEVOX Engine API](https://github.com/VOICEVOX/voicevox_engine)

## 1. 台本作成の依頼と停止

AIに「README.mdとWORKFLOW.mdを読んで、院試塾の次の動画を始めてください」と依頼する。テーマがなければAIが院試塾の情報を確認して1本提案する。提案には「承認」かレビューコメントだけを返す。承認後、AIが `prompts/` と `schemas/script.v1.schema.json` に沿って約8分の台本を用意する。ファイル操作ができないチャットでは、出力された台本JSONを実行環境に渡す。

最初は同梱の短いサンプルで試せる。

```powershell
npm run --silent draft -- examples/lab-visit/script.json
```

`work/sample-lab-visit/v001/script.md` をレビューする。台本作成はここで終了する。院試塾の公式情報を取得できない状態の台本には、指定の警告を最初の行に表示する。修正する場合は元の台本JSONから新しい版を作り、もう一度台本を提出する。

## 2. 承認またはレビュー

人間が `npm run review` で確認画面を開く。直近に提出された台本の全文と版が表示される。入力欄には **「承認」または修正したい点**を入れる。

- **承認**すると、表示していた版を署名で固定し、別プロセスで制作を開始する。動画ID、承認者名、ハッシュ、鍵の場所は仕組みが扱う。
- **レビュー**を入力すると、コメントを該当版に保存して制作を止める。AIはそのコメントを使って新しい台本版を再提出する。チャットで直接レビューを返して修正に進むこともできる。

別の担当や環境で制作を再開する場合は、承認済みの台本版と署名を渡す。実行コマンドの形式は `npm run production -- <動画ID> <台本版> <承認ファイル>`。実行側の信頼済み公開鍵は KIT_APPROVER_PUBLIC_KEY で指定できる。通常のレビュー入力にはこれらの値を入力する必要はない。

## 3. 動画を確認する

台本と承認を照合してから、VOICEVOXが台詞の文脈で選ぶ読みを照合する。不一致の語は読み上げ用の文字列のみを補正し、再照合する。字幕には台本の表記を使う。制作に使った承認済みの新出語は共通の読み一覧に追加する。既存の読みと食い違う場合は止めて確認する。

納品先は `deliverables/inshi-juku/videos/sample-lab-visit/v001/`。MP4、サムネイル、字幕、全文、タイトル、概要欄、検査結果、ハッシュ一覧が入る。ユーザーが通し視聴し、アップロードと公開を行う。

この版の映像は共通カードと字幕を主体にする。制作の再試行は新しい試行フォルダで同じ承認を照合して行う。納品済みの版を修正する場合は別の版で制作する。

## 初回検証

日本語と空白を含むWindowsフォルダに新しくcloneし、依存の導入、台本提出での停止、取得不能時の警告、未承認・改変済み台本の拒否を確認した。サンプル用の署名とVOICEVOX CORE 0.17.1を使うテスト用ローカルAPIで、11.46秒の1080p動画を出力した。「過去問」は読み上げ用のクエリで「カコモン」、字幕では「過去問」になっている。通常利用のVOICEVOXアプリとの組み合わせと約8分の実案件は別途確認する。
