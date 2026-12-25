# ARM (EzCRM) — Account Relationship Management

**ARM (Account Relationship Management，原 EzCRM)** 是一套多領域企業關係、管線追蹤與出差報銷管理系統，整合 **商機開發 (`BD`)**、**產品專案 (`PRODUCT`)**、**營運支援 (`OPS`)** 三大工作領域，並內建完整的 **出差申請與多人平行簽核**、**費用報銷與台銀歷史匯率換算**、**週／月報管理**、**多層級組織與職能角色 (`roleConfigs`) 權限控管**。

專案內建 **雙模式資料庫引擎**：
- **Firebase 雲端模式**：設定 `.env.local` 後，自動啟用 **Google 與公司 Email/密碼雙登入（Allowlist 白名單）** + **Cloud Firestore 即時雲端儲存** + **Firebase Cloud Storage 附件上傳** + **Security Rules 後端驗證**。
- **本機試用／Sandbox 模式（LocalStorage）**：未設定 Firebase 環境變數（或 `VITE_SANDBOX_MODE=true`）時，自動切換為瀏覽器 `localStorage` 單機模式，零設定即可體驗完整功能與測試多角色切換。

---

## 核心功能一覽

| 模組 | 功能重點 |
| :--- | :--- |
| **三大領域入口 (Portal / Domains)** | 依人員角色權限開放 **商機開發 (`BD`)**、**產品專案 (`PRODUCT`)**、**營運支援 (`OPS`)** 入口，各自獨立階段流程、活動類型與預設檢視 |
| **分析儀表板 (Dashboard)** | 5 大高管 KPI 卡片（潛在商機總額 USD、加權預估、BD Progress %、成交／流失統計、活動完成率）、雙視角銷售漏斗（金額 / 件數）、組織樹 / 業務 / 客戶 / 月份區間 Slicer、待辦任務清單 |
| **Pipeline（看板 / 表格 / 甘特）** | `BD` 金額統一為 **USD**（`月數量 × 單價` 自動試算）並支援看板拖曳、表格清單、週/月/季彈性甘特圖；`PRODUCT` / `OPS` 專注里程碑與事件進度追蹤（公司與聯絡人選填） |
| **客戶總覽 360° (Accounts)** | 彙整單一客戶之歷史商機總額、活躍進度、聯絡窗口名冊與內聯新增聯絡人 |
| **管理指標檢核 (Metrics)** | 依部門 / Sales Rep / 客戶分析 BD Progress %、活動量化金額、週/月區間檢核表與月度目標達成率 (`Target vs. Actual`)、CSV 一鍵匯出（含 UTF-8 BOM） |
| **活動歷程與週／月報 (Activities)** | 區分待辦與已完成歷程、逾期高亮警示、直接連動發起出差申請；支援 **週報／月報／自訂區間報告** 儲存與匯出 |
| **出差申請與簽核 (Travel)** | 支援單人／**多人平行簽核**、異動版本紀錄與作廢稽核、**Cloud Storage 雲端檔案上傳（單檔 10 MB）** 或外部雲端連結、CSV/JSON 匯出、獨立 **出差簡報（HTML 下載 / 列印另存 PDF，選配 Gemini AI 摘要）** |
| **費用報銷與匯率換算 (Expense)** | 支援台灣廠區 (`TWD`) 與其他本地貨幣 (`CNY`/`THB`/`MYR`/`USD` 等)；自動查詢出發日 **台銀歷史即期賣出匯率**（亦支援水單／自訂匯率），並提供 **獨立 HTML 下載與 A4 列印另存 PDF**（含合計列與三欄簽核格） |
| **全域快速建立 (`Ctrl/⌘ + K`)** | 任意頁面快速建立商機／專案／事件（含內聯新建公司）、活動紀錄或客戶與窗口 |
| **系統與銷售設定 (Settings)** | 分領域階段設定（鎖定 BD `Case Awarded` / `Case Lost`）、**自訂職能角色 (`roleConfigs`)**（領域與出差簽核權分離）、多層級組織樹拖曳分配、人員帳號管理（支援 **跨部兼管 `secondaryOrgIds`**、**預設簽核主管 `defaultApproverIds`**、**工號 `employeeId` 自動去空白轉大寫與防重複**）、出差四大選單、活動類型與產品線設定 |

---

## 技術堆疊

- **前端**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide Icons
- **認證、資料庫與儲存**：Firebase Authentication (Google + Email/Password) + Cloud Firestore + Cloud Storage（附 LocalStorage 雙模式抽象層）
- **AI 整合（選配）**：`@google/genai`（出差簡報摘要，使用用戶自備本機儲存之 API Key）
- **安全與現代 Web 規範**：原生 `<dialog>` 無障礙 Modal、CSP / `X-Frame-Options` / `COOP` 安全標頭、Route-level Code Splitting、深淺色模式防 FOUC 同步

---

## 快速開始（本機開發 / 單機試用）

```bash
# 1. 安裝相依套件
npm install

# 2. 啟動開發伺服器（未設定 .env.local 時自動進入 LocalStorage 展示模式）
npm run dev
```

若要連線 Firebase 雲端模式或模擬 Clean Start：

```bash
cp .env.example .env.local
# 依需求填入 Firebase Web App 設定
npm run dev
```

---

## 環境變數說明

請參考 [`.env.example`](.env.example)：

| 變數名稱 | 預設值 | 說明 |
| :--- | :--- | :--- |
| `VITE_CLEAN_START` | `true` | `true` 時不載入預設範例資料（僅 LocalStorage 模式生效；Firebase 模式預設即為 Clean Start） |
| `VITE_SANDBOX_MODE` | `false` | 設為 `true` 時強制將 CRM 與出差資料存於瀏覽器 `localStorage`（搭配獨立 Sandbox 展示用） |
| `VITE_ENABLE_FEEDBACK` | `false` | 設為 `true` 時啟用 Sandbox 測試回饋中心與浮動回饋按鈕（需啟用 Firebase 匿名登入與 `sandboxFeedbacks` 規則） |
| `VITE_MODULE_TRAVEL` | `true` | 設為 `false` 時隱藏出差與報銷模組 |
| `VITE_DEFAULT_VARIANT` | `A` | 預設版面（`A`：可折疊側欄工作台） |
| `VITE_SHOW_VARIANT_SWITCHER` | `false` | 設為 `true` 時顯示頂部 A/B/C 原型版面切換器 |
| `VITE_FIREBASE_API_KEY` | *(選填)* | Firebase Web App API Key（填入後啟用 Firebase 雲端模式） |
| `VITE_FIREBASE_AUTH_DOMAIN` | *(選填)* | Firebase Auth Domain |
| `VITE_FIREBASE_PROJECT_ID` | *(選填)* | Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | *(選填)* | Firebase Cloud Storage Bucket（啟用後支援出差單直接上傳附件） |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | *(選填)* | Firebase Messaging Sender ID |
| `VITE_FIREBASE_APP_ID` | *(選填)* | Firebase App ID |

---

## 相關文件

- [系統架構與資料模型設計](docs/ARCHITECTURE.md)
- [Firebase 雲端部署與日常帳號管理指南](docs/DEPLOYMENT.md)
- [ARM 外部唯讀整合規格書（REST + MCP Tool）](docs/ARM_External_ReadOnly_Integration_Spec.md)
- [ARM 外部唯讀 OpenAPI 3.1.0 規格檔](docs/arm-readonly-openapi.yaml)
- [B2B CRM 原始開發規格書](B2B%20CRM%20開發文件.md)

---

## Docker 部署（純靜態單機容器）

```bash
docker compose up -d --build
# 啟動後開啟 http://localhost:8080
```

> **提示**：Docker 映像檔建置預設不含 `.env.local`，會以 `VITE_CLEAN_START=true` 的 LocalStorage 模式啟動；如需連接 Firebase，請於建置前將設定寫入環境或建置參數。
