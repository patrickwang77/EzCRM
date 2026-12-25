# ARM Firebase 部署與維運指南

本指南說明如何將 **ARM (Account Relationship Management，原 EzCRM)** 部署至 Firebase 專案（如 `your-project`）。Hosting + Auth + Firestore 可運行於免費 Spark 方案；若需啟用**出差單直接上傳本機附件至 Cloud Storage**，則需升級為 **Blaze 隨用隨付方案**（仍享有每月免費額度）。

---

## 1. 事前準備

1. 前往 [Firebase Console](https://console.firebase.google.com/) 建立或選取專案（如 `your-project`）。
2. 啟用以下服務：
   - **Authentication → Sign-in method**：
     - 啟用 **Google** 登入供應商。
     - 啟用 **電子郵件／密碼（Email/Password）** 登入供應商（供公司信箱帳號登入）。
     - 確認「Authorized domains」包含所有部署網域（如 `your-site.web.app`）與本機 `localhost`。
   - **Firestore Database**：建立 Standard Edition 資料庫（建議區域：`asia-east1` 台灣）。
   - **Cloud Storage** *(選用，直接上傳附件必需)*：
     - 升級為 **Blaze** 方案後點選 **Get started**，選擇區域 `asia-east1` 與正式模式建立預設 bucket（例：`your-project.firebasestorage.app`）。
3. 在「專案設定 → 一般」取得 Web App 的 `firebaseConfig`。

---

## 2. 設定環境變數

複製範本建立 `.env.local`（已列入 `.gitignore`，切勿提交至 Git）：

```bash
cp .env.example .env.local
```

填入 Firebase Web 設定：

```env
VITE_CLEAN_START=true
VITE_SANDBOX_MODE=false
VITE_ENABLE_FEEDBACK=false
VITE_MODULE_TRAVEL=true
VITE_DEFAULT_VARIANT=A
VITE_SHOW_VARIANT_SWITCHER=false

VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

---

## 3. 建置與部署指令（雲端正式模式）

```bash
# 登入 Firebase CLI 並綁定專案
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use your-project

# 建置前端正式包
npm run build

# 完整部署（Firestore Rules / Indexes + Storage Rules + Hosting）
npx -y firebase-tools@latest deploy --only firestore,storage,hosting --project your-project --non-interactive
```

若尚未啟用 Cloud Storage bucket，可先僅部署 `firestore,hosting`：

```bash
npx -y firebase-tools@latest deploy --only firestore,hosting --project your-project --non-interactive
```

---

## 4. 初始化第一位管理員 (Bootstrap Admin)

全新資料庫尚未有任何使用者時，請在 **Firestore Database** 手動建立兩筆初始文件：

1. **`users/admin-init`**：
   ```json
   {
     "id": "admin-init",
     "name": "系統管理員",
     "email": "admin@yourcompany.com",
     "role": "ADMIN",
     "customRoleId": "role-admin",
     "orgId": null
   }
   ```
2. **`allowlist/admin@yourcompany.com`**（Document ID **必須為全小寫 Email**）：
   ```json
   {
     "userId": "admin-init",
     "email": "admin@yourcompany.com",
     "name": "系統管理員",
     "role": "ADMIN",
     "orgId": null
   }
   ```

完成後以管理員帳號登入，系統會自動建立三大領域預設階段（`BD` 6 + `PRODUCT` 6 + `OPS` 5 = 17 筆）與預設活動類型（18 筆）；出差四大選單與自訂角色 (`roleConfigs`) 亦可於後台調整。

---

## 5. Sandbox 試用區部署（LocalStorage + 雲端意見回饋）

若需部署獨立試用區（所有 CRM 與出差資料存於瀏覽器 `localStorage`，僅意見回饋透過匿名登入寫入 `sandboxFeedbacks`）：

1. 在專案根目錄建立 `.env.sandbox.local`（已列入 `.gitignore`），明確覆寫 `VITE_CLEAN_START=false`（避免繼承 `.env.local` 的 `true`）：

```env
VITE_SANDBOX_MODE=true
VITE_CLEAN_START=false
VITE_ENABLE_FEEDBACK=true
VITE_MODULE_TRAVEL=true
VITE_DEFAULT_VARIANT=A
VITE_SHOW_VARIANT_SWITCHER=false

VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-sandbox-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-sandbox-project
VITE_FIREBASE_STORAGE_BUCKET=your-sandbox-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

2. 以 Sandbox 模式建置並搭配 [`firebase.sandbox.json`](../firebase.sandbox.json) 部署：

```bash
npx vite build --mode sandbox
npx -y firebase-tools@latest deploy --config firebase.sandbox.json --only firestore,storage,hosting --project your-sandbox-project --non-interactive
```

---

## 6. 日常人員維護注意事項

- 進入 **「系統設定 → 人員帳號管理」** 新增或編輯人員：
  - **員工編號 (`employeeId`)** 會自動去空白並轉全大寫，且禁止與其他人員重複。
  - 儲存人員時系統會自動同步寫入 `users` 與 `allowlist`；變更所屬部門時會同步更新該員名下商機的 `orgId`。
  - 刪除人員前需先確認該員名下無負責之商機，且系統至少需保留一位 `ADMIN` 管理員。
- 新增 `users` 與 `allowlist` 後，若對方要使用公司 Email + 密碼登入且公司郵件系統會攔截驗證信，請由管理員於 Firebase Console → Authentication 或透過 Admin SDK 完成帳號建立與驗證。
