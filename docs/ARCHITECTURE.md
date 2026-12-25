# ARM 系統架構與資料模型

## 1. 雙模式資料庫與儲存抽象層

ARM（原 EzCRM）將所有資料讀寫封裝於抽象服務層，並依環境變數（`VITE_FIREBASE_*` 與 `VITE_SANDBOX_MODE`）動態切換雲端與本機儲存引擎：

```text
React UI Pages / Modules / Contexts
          │
          ├── src/services/db.ts                  (共用業務邏輯、RBAC 過濾、KPI/漏斗、employeeId 正規化)
          ├── src/modules/travel/travelDb.ts      (出差申請、多人平行簽核、費用報銷與出差選單)
          └── src/modules/travel/travelAttachmentService.ts (附件上傳與清理)
          │
     ┌────┴────────────────────────────────────────────────┐
     ▼ (Firebase 雲端模式)                                  ▼ (LocalStorage / Sandbox 模式)
firestoreAdapter.ts + Firebase Auth                   localStorage
+ Cloud Firestore (17 個集合)                         (單機 / 瀏覽器獨立展示)
+ Firebase Cloud Storage (travelAttachments/)         (<= 2 MB DataURL 暫存預覽)
```

- **共用過濾與計算邏輯**：不論底層來自 Firestore 或 `localStorage`，商機月區間判定 (`isOppInMonthRange`)、加權業績計算 (`getAnalyticsKPI`)、組織樹向下彙總 (`getSubOrgIds`)、跨部兼管範圍 (`getUserManagedOrgIds`) 與 `employeeId` 正規化 (`normalizeEmployeeId`) 皆執行同一套純函式。
- **三大領域架構 (`src/config/domains.ts`)**：`BD`（商機開發，金額單位統一 USD）、`PRODUCT`（產品專案）、`OPS`（營運支援）；透過 `stage.domain`、`activityType.domain` 與 `opportunity.domain`（舊資料未填預設視為 `'BD'`）進行領域隔離。

---

## 2. Cloud Firestore 集合結構（共 17 個集合）

| 集合名稱 | Document ID | 用途 | 寫入權限 |
| :--- | :--- | :--- | :--- |
| `allowlist` | `email`（全小寫） | 登入白名單與 O(1) Security Rules 角色查表（僅含 `userId`, `email`, `name`, `role`, `orgId`） | `ADMIN` |
| `users` | `user.id` | 人員帳號、底層 RBAC `role`、職能角色 `customRoleId`、主部門 `orgId`、兼管部門 `secondaryOrgIds`、預設簽核主管 `defaultApproverIds`、正規化工號 `employeeId` 與登入中繼資料 | `ADMIN`（本人僅可更新 `authUid`/`photoURL`/`lastLoginAt`） |
| `roleConfigs` | `role.id` | 自訂職能角色（`code`, `permissionLevel`, `allowedDomains`, `canApproveTravel`, `color`, `isSystem`） | `ADMIN` |
| `organizations` | `org.id` | 多層級部門樹 (`parentId`) | `ADMIN` |
| `stages` | `stage.id` | 三大領域階段設定（含 `domain` 與 `outcome`: `OPEN`/`WON`/`LOST`） | `ADMIN` |
| `activityTypes` | `type.id` | 分領域活動類型、量化單價 (`unitCost`) 與 `supportsTravel` | `ADMIN` |
| `budgetItems` | `item.id` | 商機費用預算科目 | `ADMIN` |
| `companies` | `comp.id` | 客戶公司基本資料 | 已授權使用者 |
| `contacts` | `contact.id` | 客戶聯絡窗口名冊 | 已授權使用者 |
| `productLines` | `prod.id` | 產品線清單 | 已授權使用者 |
| `salesTargets` | `YYYY-MM` | 各月份全公司銷售目標金額 (USD) | `ADMIN` / `BU_HEAD` |
| `opportunities` | `opp.id` | 商機／產品專案／營運支援主檔（含 `domain`, `schedules`, `budgets`, `tags`） | `ADMIN`/`BU_HEAD` 全部；`AM` 僅限本人 `userId` |
| `activities` | `act.id` | 互動歷程與待辦任務（含預留 `tags`） | `ADMIN`/`BU_HEAD` 全部；`AM` 僅限本人 `userId` |
| `periodicReports` | `report.id` | 週報／月報／自訂區間報告（`week`/`month`/`custom`） | `ADMIN`/`BU_HEAD` 全部；`AM` 僅限本人 `userId` |
| `travelOptions` | `opt.id` | 出差四大下拉選單（`tripCategory`, `advanceCurrency`, `location`, `expenseCategory`） | `ADMIN` |
| `travelRequests` | `trip.id` | 出差申請單（含 `tripNo`, `approverUserIds`, `approvedByUserIds`, `approvalHistory`, `attachments`, `revisions` 版本歷程） | 申請人／指定簽核主管／`ADMIN`/`BU_HEAD`（依狀態轉換規則控管） |
| `expenseClaims` | `claim.id` | 費用報銷單（含 `baseCurrency`, `exchangeRates` 匯率換算子表、`items` 費用明細與 `totalsByCurrency`） | `ADMIN`/`BU_HEAD` 全部；`AM` 僅限本人 `userId` |

---

## 3. Firebase Cloud Storage 結構

出差申請單本機檔案上傳使用 Firebase Cloud Storage（需升級 Blaze 方案並啟用預設 bucket）：

- **正式路徑**：`travelAttachments/{ownerUid}/{tripKey}/{attachmentId}_{safeFileName}`
- **安全規則 (`storage.rules`)**：
  - 僅限已驗證登入使用者 (`request.auth != null && request.auth.token.email_verified == true`) 可讀取。
  - 僅本人 UID (`request.auth.uid == ownerUid`) 可新增、覆寫或刪除自己上傳的檔案。
  - 單檔大小限制：`0 < size <= 10 MB`（`10 * 1024 * 1024` bytes）。
  - 其餘所有路徑預設全面拒絕（`allow read, write: if false`）。
- 外部雲端連結（`sourceType: 'LINK'`，如 SharePoint / OneDrive / Google Drive）直接記錄網址於 Firestore `travelRequests.attachments`，不佔用 Storage。

---

## 4. 身分驗證與權限設計（RBAC + 職能角色分離）

1. **雙軌登入驗證（Authentication）**：
   - 支援 **Google Popup 登入** 與 **公司 Email / 密碼登入**（需 `email_verified == true`）。
   - 若公司郵件閘道攔截驗證信，可由管理員透過 Firebase Console → Authentication 或 Admin SDK 完成帳號建立與 `emailVerified: true` 驗證。
2. **白名單綁定（Authorization）**：
   - 登入後透過 `allowlist/{emailLower}` O(1) 對應至 `users/{userId}`，未在白名單內者前後端皆拒絕存取。
3. **底層 RBAC 層級 × 自訂職能角色 (`roleConfigs`)**：
   - **底層 RBAC (`user.role`)**：維持 `ADMIN` / `BU_HEAD` / `AM` 三級，與 Firestore Security Rules 嚴格相容：
     - `ADMIN`：全公司資料讀寫、全領域存取、出差簽核、系統後台設定。
     - `BU_HEAD`：所屬主部門 `orgId` 與兼管部門 `secondaryOrgIds` 及其所有子部門樹之檢視與管理。
     - `AM`：個人名下商機／專案／活動／週月報／報銷隔離控管（若被指定為出差簽核主管，亦可讀寫待本人簽核之出差單）。
   - **職能角色 (`customRoleId` → `roleConfigs`)**：決定 **可進入領域 (`allowedDomains`)** 與 **是否具備出差簽核權 (`canApproveTravel`)**（`ADMIN` 永遠允許全部領域與簽核；其餘人員若已對應 `roleConfigs`，以 `rc.canApproveTravel` 為準）。
4. **多人平行出差簽核 (`defaultApproverIds`)**：
   - 申請人可指定多位預設簽核主管，送審時採平行確認，全體核准後轉為 `APPROVED`；系統防止自我核准（匯入時會自動剔除自我指派）。
5. **員工編號 (`employeeId`) 正規化與唯一性**：
   - 作為外部系統整合主鍵（詳見 [`ARM_External_ReadOnly_Integration_Spec.md`](ARM_External_ReadOnly_Integration_Spec.md)）。
   - 前後端 (`Settings.tsx`、`db.ts`、`firestoreAdapter.ts`) 寫入時統一經 `normalizeEmployeeId()` 去空白、轉全大寫，並強制阻擋重複工號。
