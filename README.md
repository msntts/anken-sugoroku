# 案件すごろく

小さい案件がそれぞれ今どんな状態かを、すごろくの盤面で一目で見渡すためのアプリ。
製品の絵と技術の絵を載せた車が、案件1つを表す。

## 動かす

Node.js 24 以上と pnpm が必要。初回だけ `pnpm install` を実行する。

| したいこと | コマンド |
|---|---|
| 使う（http://localhost:3000） | `pnpm start` |
| デモの HTML を作る | `pnpm demo` → `apps/web/dist-demo/index.html` を開く |
| 開発する | `pnpm dev` |
| 型検査とテスト | `pnpm check` |
| 画面操作のテスト（Edge を使う） | `pnpm e2e` |
| 業務モデルの検査（検査の道具は含まれていない） | `pnpm model` |

依存パッケージは、公開から7日以上たった版だけを使う。設定は `pnpm-workspace.yaml`、CI や配置では `pnpm install --frozen-lockfile` を使う。

デモの HTML は1枚で完結する。見る人に Node.js もサーバーも要らない。データは開いたブラウザの中だけに残る。

`main` に push すると、GitHub Actions（`.github/workflows/demo.yml`）が同じデモを作り、https://msntts.github.io/anken-sugoroku/ に公開する。

### サーバーの設定（環境変数）

| 名前 | 初めの値 | 内容 |
|---|---|---|
| `HOST` | `127.0.0.1` | ほかのPCからも使うときは `0.0.0.0` |
| `PORT` | `3000` | |
| `DATA_DIR` | `data` | データの置き場所 |

**ログインはない。** `HOST=0.0.0.0` にすると、同じネットワークの誰でも見て、変えられる。インターネットには公開しない。

### データ

`data/` をフォルダーごと写せばバックアップになる（サーバーを止めてから写す）。

- `anken.sqlite` 駒と履歴
- `images/` 登録した絵
- `boards/2026.json` その年度の盤面の設定。保存すると、開いている画面にすぐ反映される
  - `initialSquareId` 新しい駒を置くマスの `id`。なければ一番上のマスを使う
  - `squares` からマスを消すと、乗っていた駒は初期状態のマスに戻る

## 作り

```
apps/web        画面（React）
apps/server     自宅サーバー（Hono、SQLite、フォルダー）
packages/core   業務ルールと、2つの境目のインターフェース
domain/         何をなぜ作るかの正は spec.md。ほかにモデル、用語集、テストの一覧
```

境目は2つで、どちらも `packages/core/src/ports.ts` にある。

| 境目 | デモ | 自宅サーバー |
|---|---|---|
| ① `GameApi` 画面から見た窓口 | ブラウザの中で直接呼ぶ | HTTP |
| ② `Store` など、業務ルールから見た保存先 | localStorage | SQLite とフォルダー |

①は `apps/web/src/api/index.ts`、②は `apps/server/src/setup.ts` で切り替える。
AWS に移すときは、②の実装とログイン、変更の通知を足す。
`packages/core/test/contract.ts` のテストを、新しい実装にもそのまま流せる。

## 旧版

このリポジトリは、次の2つを1つに統合して作り直したもの。コードは引き継いでいない。

- [AnkenSugoroku](https://github.com/msntts/AnkenSugoroku) 画面（Angular）
- [AnkenSugoroku.Server](https://github.com/msntts/AnkenSugoroku.Server) API（Flask）

旧版の開発に参加してくれた皆さんに感謝します。
