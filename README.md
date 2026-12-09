# codeyomi

**コードを選んで ⌘E。AI がその部分を、周辺とのつながりまで含めて解説するデスクトップアプリ。**

引き継いだばかりのコードや、初めて読むリポジトリを理解するための道具です。フォルダを開いてコードを選択し、ショートカットを押すと、Claude または Codex（GPT）が解説を返します。

![screenshot](docs/screenshot.png)

## 特徴

- **ショートカット一発で解説**：選択してから ⌘E（解説）、⌘⇧E（やさしく解説）、⌘⇧R（レビュー）を押すだけ。プロンプトとキーは設定画面で自由に追加・変更できる
- **周辺情報を自動で付ける**：選択箇所を含む関数、その呼び出し元・呼び出し先、ファイルの役割を静的解析で集め、AI に一緒に渡す。チャットに貼り付けるだけでは得られない文脈で答えが返る
- **API キー不要**：普段ログインしている `claude`（Claude Code）や `codex`（Codex CLI）をそのまま使う
- **続けて質問できる**：解説カードの下から追加の質問ができる
- **送った内容が見える**：AI に実際に渡した文章をカードごとに確認できる

## 必要なもの

- macOS（ショートカットは ⌘ キー前提）
- Node.js 18 以上
- Python 3.8 以上（解析用。外部ライブラリは不要）
- 次のどちらか、または両方（ログイン済みのもの）
  - [Claude Code](https://claude.com/claude-code)（`claude` コマンド）
  - [Codex CLI](https://github.com/openai/codex)（`codex` コマンド）

## インストールと起動

```bash
git clone https://github.com/gurajio/codeyomi.git
cd codeyomi
npm install
npm start
```

## 使い方

1. 「📂 フォルダを開く」（⌘O）で、読みたいコードのフォルダを選ぶ
2. 左のツリーからファイルを開く（上部のプルダウンで関数・クラスへ移動できる）
3. 解説してほしい部分を選択して、ショートカットを押す

| キー（初期値） | プロンプト |
|---|---|
| ⌘E | 解説 |
| ⌘⇧E | やさしく解説 |
| ⌘⇧R | レビュー |

右上のプルダウンで、使う AI（Claude / Codex）を切り替えられます。

## 設定（⌘,）

| 項目 | 内容 |
|---|---|
| 使う AI・モデル | Claude（sonnet / opus / haiku など）か Codex か。コマンドのパスも指定できる |
| 周辺情報を自動で付ける | オフにすると、プロンプトと選択範囲だけを送る |
| Claude にファイル閲覧を許可 | オンにすると、Claude が読み取り専用でフォルダ内を調べてから答える（深く調べられるが遅くなる） |
| プロンプトとショートカット | 追加・編集・削除ができる。キーはボタンを押してから、使いたい組み合わせを押すだけ |

プロンプトの中で使える変数：

| 変数 | 中身 |
|---|---|
| `{{selection}}` | 選択したコード |
| `{{file}}` | ファイルのパス |
| `{{startLine}}` `{{endLine}}` | 選択範囲の行番号 |
| `{{language}}` | 言語名 |
| `{{context}}` | 自動で集めた周辺情報 |
| `{{folder}}` | フォルダ名 |

`{{selection}}` や `{{context}}` を書かなかった場合は、末尾に自動で追加されます。設定は `~/Library/Application Support/codeyomi/settings.json` に保存されます。

## 仕組み

```
画面（renderer/）── IPC ──> メインプロセス（main.js）
                              ├─ codemap.py でフォルダを解析（関数・クラス・import・呼び出し関係）
                              ├─ 選択範囲の周辺情報を集めて、プロンプトを組み立てる
                              └─ claude -p / codex exec を実行し、回答を画面に少しずつ流す
```

解析に対応している言語：Python（構文解析）、JavaScript / TypeScript・Go・Java・Kotlin・Rust・Ruby・PHP・Swift・C/C++（パターン抽出）。呼び出し関係は名前と import からの推定です。

## おまけ：コード理解レポート（codemap.py）

解析エンジンの `codemap.py` は単体でも使えます。リポジトリ全体を 1 枚の HTML レポートにまとめます（読む順番のおすすめ、ホットスポット、依存関係、関数の役割一覧、TODO、差分レビュー）。

```bash
python3 codemap.py /path/to/repo --open           # 全体レポート
python3 codemap.py /path/to/repo --diff main      # main からの変更をレビュー
python3 codemap.py /path/to/repo --ai             # 重要ファイルの関数の役割を Claude で要約
```

## セキュリティとプライバシー

- 選択したコードと周辺情報は、選んだ AI のサービス（Anthropic / OpenAI）に送られます。会社のコードに使う場合は、社内ルールを確認してください
- Claude は、ツールと MCP コネクタを無効にして起動します（ファイル閲覧を許可したときだけ Read / Grep / Glob を使える）
- Codex は読み取り専用のサンドボックスで実行します
- コード中のコメントなどに書かれた指示には従わないよう、プロンプトで AI に伝えています

## 開発

```bash
# 自動テスト（アプリを起動 → フォルダを開く → 行を選択 → ⌘E → スクリーンショット）
CE_SELFTEST='{"folder":"/path/to/repo","file":"src/app.py","start":10,"end":20,"outDir":"/tmp/out"}' npm start
```

## ライセンス

[MIT](LICENSE)
