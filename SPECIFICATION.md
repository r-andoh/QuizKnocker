# 📖 QuizKnocker (クイズノッカー) システム仕様書

本ドキュメントは、**QuizKnocker（クイズノッカー）** のアーキテクチャ、データ構造、UI/UX仕様、同期エンジン、およびOBS表示仕様を網羅した包括的な仕様書です。
コードレビュー、機能拡張、およびメンテナンス時の設計リファレンスとして使用します。

---

## 1. システム概要

- **システム名**: QuizKnocker (クイズノッカー)
- **種別**: リアルタイム得点管理 ＆ OBS透過オーバーレイ送出Webシステム
- **主な用途**: YouTubeクイズ配信、生放送番組、オンライン・オフラインクイズ大会、リアルイベント
- **基本設計原則**:
  1. **ゼロ外部依存 (Zero Dependencies)**: Node.js 標準モジュール（`http`, `fs`, `path`, `url`）およびブラウザ標準API（`BroadcastChannel`, `Server-Sent Events`, `localStorage`）のみで完結。`npm install` なしで即座に動作。
  2. **ローカルファースト＆ハイブリッド同期**: オフライン・単一PC内では `BroadcastChannel` + `localStorage` で完全動作し、複数端末・ネットワーク運用時は標準SSE（Server-Sent Events）により双方向リアルタイム同期。
  3. **OpenAI ChatGPT トーン＆マナー**: ミニマル、高コントラスト、洗練されたカード型UI、エメラルドグリーン（`#10a37f`）を基調とした上質なデザイン。
  4. **放送品質 (Broadcast Ready)**: 1920×1080 配信画面に最適化されたタイポグラフィ、数字カウントアップ、加減点バッジ、遅延リビール演出。

---

## 2. システム構成とファイル構造

```
QuizKnocker/
├── backup/              # デフォルトのバックアップ・CSV書き出し保存フォルダ
├── server.js            # Node.js標準モジュールのみによるHTTP/SSE/Backupサーバー
├── app.js               # 共通データストア、同期エンジン、得点計算、Undo履歴スタック
├── admin.html           # 管理者ダッシュボード（HTML構造）
├── admin.css            # 管理画面スタイル（ChatGPTデザイン、スライドアニメーション）
├── admin.js             # 管理画面ロジック（マトリックス表、タブ制御、ドラッグ操作）
├── scores.html          # 点数表示モニター画面（OBS非表示時も常時確認可能なレスポンシブ画面）
├── index.html           # OBS配信用透過オーバーレイ（HTML構造）
├── style.css            # OBS画面スタイル（Gen Interface JP、単一50%シャドウ）
├── overlay.js           # OBSオーバーレイ描画・アニメーション制御・遅延リビール
├── README.md            # プロジェクト概要・簡易起動ガイド
├── QuizKnocker_操作マニュアル.md # 初心者向け操作マニュアル（準備・本番運用・共有・FAQ）
└── SPECIFICATION.md     # 本仕様書
```

### コンポーネント役割

| ファイル | 役割・機能 |
| :--- | :--- |
| **`server.js`** | ポート 3000 で静的ファイル配信、`/api/state`（REST取得/保存）、`/api/events`（SSE配信）。外部npmパッケージ不使用。 |
| **`app.js`** | `QuizKnockerStore` クラス。状態保持、`localStorage` 永続化、`BroadcastChannel` 配信、得点計算、未反映（Draft）管理、Undo履歴（`historyStack`）。 |
| **`admin.html/.css/.js`** | 回答マトリックス入力表、OBS表示/非表示切替、OBS画面更新（未反映時オレンジ点灯＆シェイク）、Undo（確認ダイアログ付き）、右カラム開閉、共有タブ（OBS/点数表示/管理画面URLコピー）。 |
| **`scores.html`** | 点数表示専用モニター画面。OBSの表示/非表示状態に影響されず、MC・審査員・回答者・手元端末からいつでもチーム名・現在得点・所属メンバーを常時確認可能。 |
| **`index.html/.css/.js`** | 透過オーバーレイ画面。`Gen Interface JP` フォントによる洗練された表示、ローリングナンバー（250ms）、浮遊加減点バッジ（1.2s）、表示切替時遅延アニメーション。 |

---

## 3. データモデル & 状態定義 (State Schema)

ストアは単一の JavaScript オブジェクト（JSONシリアライズ可能）として管理されます。

```typescript
interface QuizState {
  settings: {
    title: string;               // イベント・番組タイトル
    showQuestionInfo: boolean;   // 問題情報表示フラグ
    showMemberAnswers: boolean;  // メンバー別回答表示フラグ
    bgTransparent: boolean;      // OBS背景透過 (true: 透過, false: 暗色背景)
    overlayVisible: boolean;     // OBS画面のスコアボード表示/非表示
  };
  questionTypes: QuestionType[]; // 回答方式一覧
  teams: Team[];                 // チーム一覧
  members: Member[];             // メンバー（参加者）一覧
  questions: Question[];         // 問題一覧
  currentQuestionId: string;     // 現在出題中の問題ID
  responses: Record<string, Record<string, ResponseItem>>; // [questionId][memberId]
  manualAdjustments: Record<string, number>;               // [teamId]: チーム単位の手動加減点
}

interface Team {
  id: string;                    // 一意のチームID (例: "team-1")
  name: string;                  // チーム名 (例: "レッドフェニックス")
  color: string;                 // チームカラーHEX (例: "#10a37f")
}

interface Member {
  id: string;                    // 一意のメンバーID (例: "mem-1")
  teamId: string;                // 所属チームID
  name: string;                  // メンバー氏名 (例: "たなか")
  avatar: string;                // FontAwesomeアイコンクラス (例: "fa-user")
}

interface Question {
  id: string;                    // 一意の問題ID (例: "q-1")
  title: string;                 // 問題番号 (例: "第1問")
  text: string;                  // 問題文
  targetScope: 'individual' | 'team'; // 採点対象 (個人別 or チーム一括)
  type: string;                  // 回答方式ID ("marubatsu" | "choice3" | "choice4" | "sort4" | "free")
  choices: string[];             // 選択肢の配列 (例: ["A", "B", "C", "D"])
  correctAnswer: string;         // 正解文字列 (例: "A" または並べ替え "A,B,C,D")
  points: number;                // 正解時獲得ポイント
  hasPenalty: boolean;           // 減点機能の有効／無効
  penaltyPoints: number;         // 1回あたりの減点ポイント（0以上の数値）
}

interface ResponseItem {
  answer: string;                // 提出回答
  isCorrect: boolean;            // 正誤判定フラグ
  points: number;                // 当該回答で獲得/減点されたポイント
}
```

---

## 4. 回答方式の種類 (Question Types)

システムは5つの基本回答方式を標準サポートします。

| ID | 名称 | 選択肢 | 管理画面での入力UI | 正誤判定ルール |
| :--- | :--- | :--- | :--- | :--- |
| **`marubatsu`** | ○ ✕ (マルバツ) | `['○', '✕']` | 均一サイズの ○ / ✕ ボタン | `answer === correctAnswer` |
| **`choice3`** | 3択 | `['A', 'B', 'C']` | 横一列の A, B, C ボタン | `answer === correctAnswer` |
| **`choice4`** | 4択 | `['A', 'B', 'C', 'D']` | 2×2 または横並びの独立ボタングループ | `answer === correctAnswer` |
| **`sort4`** | 並べ替え (4択) | `['A', 'B', 'C', 'D']` | A, B, C, D 独立ボタン＋上部に選択順序番号バッジ | ボタンを押した順番が完全一致（例: `B,A,D,C`）で正解 |
| **`free`** | フリー回答 | `[]` | テキスト入力欄 ＋ 正解判定チェックボックス | テキスト完全一致または手動チェックで正解 |

---

## 5. 得点計算エンジン仕様

得点は `store.getComputedScores(state)` により純粋関数としてリアルタイム算出されます。

1. **初期得点**: 全チーム 0 ポイント。
2. **問題別スコア集計**:
   - 各問題（`q`）について、参加者の回答（`responses[q.id][m.id]`）を集計。
   - **正解の場合**: `+ q.points` をチーム得点に加算。
   - **不正解の場合**: `penalty` が設定されていれば `- q.penalty` をチーム得点から減算。
3. **手動得点補正**:
   - `manualAdjustments[teamId]` が存在する場合、チーム得点に合算。管理画面の「補正」欄で入力し、通常の回答と同様にOBS更新時に反映。
4. **戻り値**:
   ```javascript
   {
     teamScores: { "team-1": 40, "team-2": 20 },
     memberScores: { "mem-1": 30, "mem-2": 10, "mem-3": 20, "mem-4": 0 },
     detailedResults: { ... }
   }
   ```

---

## 6. 同期 & 状態ライフサイクル（下書き・反映・Undo）

### A. 下書き（Draft）と即時反映
- 管理画面で回答ボタンや得点表を操作した際、`store.saveState(false)` が呼ばれ、変更は **下書き（Draft）** として保持されます。
- 「**OBS画面を更新**」ボタンが **鮮やかなオレンジ色（`#f97316`）** に点灯し、1回だけ小刻みにシェイク（`shake-once`）して管理者に未反映変更を通知します。
- 「**OBS画面を更新**」をクリックすると、`store.commitAndBroadcast()` により変更が確定し、OBS画面および全接続クライアントへ送信されます。

### B. Undo（元に戻す）履歴スタック
- **履歴保存**: `commitAndBroadcast()` 実行直前の状態スナップショットを `historyStack`（最大30件、`sessionStorage` 永続化）に退避。
- **Undoボタン**: 「OBS画面を更新」の右隣に配置された 38px 円形ボタン（`↶`）。
- **確認プロセス**: クリック時に `confirm('本当に戻しますか？')` を表示。
- **承認時**: 直前の状態スナップショットを復元し、自動再計算＆OBSへの再ブロードキャストを実行。
- **ショートカット**: 管理画面上で `Ctrl + Z`（Mac: `Cmd + Z`）でも作動。

---

## 7. 管理画面 UI / UX 設計仕様

### A. レイアウト構造（左右完全対称）
- **左カラム (`.left-matrix-column`)**:
  - ヘッダーバー（高さ 34px）: `🧠 QuizKnocker` ロゴ
  - メインカード: 回答マトリックス表
    - 上段: `[ 👁 表示中 / 非表示中 ]`（ピル型）＋ `[ 📋 URLコピー ]`（38px正円）
    - 下段: `[ 🔄 OBS画面を更新 ]`（ピル型）＋ `[ ↶ Undo ]`（38px正円）
- **右カラム (`.right-inspector-column`)**:
  - ヘッダーバー（高さ 34px）: ピル型タブバー ＋ 折りたたみボタン `( ❯❯ )`（38px正円）
  - メインカード: 選択中のインスペクターコンテンツ（高さ・開始位置が左側と完全一致）

### B. 右カラム折りたたみ（スライドアニメーション）
- `( ❯❯ )` ボタンクリック時、右カラムが右方向へ滑らかにスライドアウト（0.32秒, `translateX(100%)`）。
- 左カラムの回答マトリックス表がフルワイドに拡張。
- 画面右上の同位置に **エメラルドグリーンの復元ボタン `( ❮❮ )`** が表示され、ワンクリックで復元。
- 開閉状態は `localStorage`（`quiz_knocker_sidebar_collapsed`）に自動永続化。

### C. タブナビゲーション
- ピル型（`border-radius: 9999px`）のカプセルデザイン。
- タブ切り替え時、選択中の白いピルインジケーター（`.inspector-tab-indicator`）が左右へ滑らかにスライド移動（0.22秒）。
- 下部コンテンツは瞬時切り替え（チラつき防止）。

---

## 8. OBSオーバーレイ表示仕様 (`index.html`)

### A. タイポグラフィ & ビジュアル
- **得点数字**:
  - フォント: 英数字は **`Montserrat`**、日本語は **`Noto Sans JP`**（Google Fonts、Windows/Mac完全共通）
  - サイズ: `7.4rem`
  - 太さ: **`500` (Medium)**（スマートで知的な洗練されたフォルム）
  - 影: 単一の自然な50%ドロップシャドウ（`text-shadow: 0 4px 14px rgba(0, 0, 0, 0.5)`）
- **チーム名**:
  - フォント: `Noto Sans JP` (Weight 800)
  - サイズ: `1.85rem`
  - 影: `text-shadow: 0 3px 8px rgba(0, 0, 0, 0.5)`
- **レイアウト**:
  - コンテナ幅: `max-width: 1080px; margin: 0 auto; gap: 24px;`（画面中央にまとまりのある配信レイアウト）

### B. アニメーション仕様
1. **ローリングカウンター (250ms)**: 点数変化時に数字が高速回転カウントアップ/ダウン。
2. **浮遊加減点バッジ (1.2s)**: スコアボックス前面に純白の `▲10pt` / `10pt▼` がポップアップし、フワッと上/下へ浮き上がってフェードアウト。
3. **高速透過フェード (150ms)**: 表示/非表示切り替え時は移動を伴わず、純粋な不透明度フェードで高速切り替え。
4. **遅延リビール演出**:
   - スコアが「非表示中」の間に入力された変更は、表示に切り替えた瞬間にカウントアップ＆加減点バッジが華やかに発火。

---

## 9. 動作確認・検証手順

1. **起動**:
   ```bash
   node server.js
   ```
2. **アクセス**:
   - 管理画面: `http://localhost:3000/admin.html`
   - OBS表示画面: `http://localhost:3000/index.html`
3. **確認項目**:
   - 回答マトリックスで得点を入力 → 「OBS画面を更新」がオレンジ点灯＆1回シェイク。
   - 更新ボタンを押すと、OBS画面で数字がローリングカウントアップ＆加点バッジ表示。
   - Undoボタン（`↶`）を押して確認ダイアログでOK → 直前の状態にロールバック。
   - 非表示ボタンでOBSを隠した状態で得点を入力・更新 → 表示ボタンを押すと、現れた瞬間にカウントアップ演出が作動。
   - 右カラム折りたたみボタン `( ❯❯ )` を押すとスライドアウトし、緑の `( ❮❮ )` で復元。
