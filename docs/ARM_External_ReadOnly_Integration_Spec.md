# ARM 外部唯讀整合規格書（REST OpenAPI + MCP Tool 定義）

> **文件狀態**：純規格文件（v1.0.0），不改動任何執行程式、零維護成本。  
> **對應系統**：ARM (Account Relationship Management / EzCRM)  
> **更新日期**：2026-12-25  
> **配套檔案**：[`docs/arm-readonly-openapi.yaml`](./arm-readonly-openapi.yaml)（OpenAPI 3.1.0 YAML，可直接匯入 Swagger / Postman / API Gateway）

---

## 1. 整合總覽與工號主鍵規範

本規格書定義外部系統（ERP / HR / BI / 財會系統 / AI Agent MCP Client）以**唯讀（Read-Only）**方式查詢 ARM 系統內單一員工相關資料的標準契約。

### 1.1 主鍵規範：`employeeId`
- 所有人員維度查詢 API 與 MCP Tool 皆以員工編號 `employeeId` 為路徑／輸入主鍵。
- ARM 系統設定維護人員時，已強制對 `employeeId` 執行以下正規化並阻擋重複值：
  - 去除所有空白字元（`\s+`）
  - 轉為全大寫（`.toUpperCase()`）
  - 例：`" e01990001 "` → `"E01990001"`、`"emp001"` → `"EMP001"`
- 外部呼叫端傳入 `employeeId` 時，後端應先做相同正規化後再比對查詢。

### 1.2 金額與日期慣例
- **商機開發 (`BD`) 金額單位**：統一為 **USD**（`amount = monthlyQuantity * unitPrice`）。產品專案 (`PRODUCT`) 與營運支援 (`OPS`) 之 `amount`、`monthlyQuantity`、`unitPrice`、`winProbability` 固定為 `0`。
- **費用報銷單 (`expenseClaims`)**：保留原幣明細 (`amount`, `currency`)、匯率換算子資料表 (`exchangeRates`) 與折合本地基準貨幣 (`baseCurrency`，預設 `TWD`) 之預估金額 (`twdAmount`, `totalTwdAmount`)。
- **日期格式**：
  - 日期：`YYYY-MM-DD`（例：`2026-12-24`）
  - 日期時間：`YYYY-MM-DD HH:mm`（本地時區，例：`2026-12-24 09:30`）
  - ISO 時間戳（選用）：`YYYY-MM-DDTHH:mm:ss+08:00`

### 1.3 可開放資料範圍一覽

| 資料類別       | REST Endpoint                                         | MCP Tool 名稱                            | 主要篩選條件                                                |
| ---------- | ----------------------------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| 出差申請單      | `GET /api/v1/employees/{employeeId}/travel-requests`  | `arm_get_travel_requests_by_employee`  | `startDate`, `endDate`, `status`, `domain`, 分頁        |
| 費用報銷單與匯率明細 | `GET /api/v1/employees/{employeeId}/expense-claims`   | `arm_get_expense_claims_by_employee`   | `startDate`, `endDate`, `status`, 分頁                  |
| 商機／專案／營運支援 | `GET /api/v1/employees/{employeeId}/opportunities`    | `arm_get_opportunities_by_employee`    | `startDate`, `endDate`, `domain`, `status`, 分頁        |
| 活動紀錄       | `GET /api/v1/employees/{employeeId}/activities`       | `arm_get_activities_by_employee`       | `startDate`, `endDate`, `status`, `opportunityId`, 分頁 |
| 週月報        | `GET /api/v1/employees/{employeeId}/periodic-reports` | `arm_get_periodic_reports_by_employee` | `startDate`, `endDate`, `periodType`, 分頁              |
| 限時附件連結換發   | `GET /api/v1/attachments/{attachmentId}/signed-url`   | `arm_get_attachment_signed_url`        | `ttlSeconds`（60–1800，預設 900）                          |

---

## 2. 安全規格

### 2.1 Bearer Token 驗證（OAuth 2.0 / 靜態高強度服務金鑰）
- 所有請求必須攜帶 HTTP Header：
  ```http
  Authorization: Bearer <ARM_READONLY_ACCESS_TOKEN>
  ```
- **最小權限 Scope 設計**（建議拆分）：
  - `arm.read.travel`：出差申請單與限時附件連結
  - `arm.read.expense`：費用報銷單與匯率明細
  - `arm.read.pipeline`：商機／產品專案／營運支援事件與活動紀錄
  - `arm.read.reports`：週月報
  - `arm.read.all`：上述全部唯讀權限
- **金鑰管理與輪換**：
  - 僅允許存於 Secret Manager / 伺服器環境變數，禁止嵌入前端或提交至版本控制。
  - Token 格式建議至少 256-bit 隨機熵值，並支援「雙金鑰並行（Primary + Next）」平滑輪換，建議每 **90 天** 輪換一次。
  - 伺服器端僅儲存 Token 之 **SHA-256 雜湊值**，禁止明文記錄於日誌。

### 2.2 IP 白名單（Network Allowlist）
- 於 API Gateway / Cloudflare / Google Cloud Armor 層強制啟用來源 IP 白名單（CIDR 格式）：
  - 僅放行公司總部出口 IP、ERP／BI 排程伺服器固定 IP、核准之 MCP Host 出口 IP。
  - 非白名單來源一律於邊緣層拒絕並回傳 `403 Forbidden`（錯誤碼 `IP_NOT_ALLOWED`）。
  - 禁止直接開放 `0.0.0.0/0` 無保護存取。

### 2.3 限時簽章附件連結（Signed URL）
- ARM 的出差申請單附件（`attachments[]`）**不得**於列表 API 直接回傳永久公開 URL 或 Firebase Storage 長效 Token。
- 列表 API 僅回傳附件中繼資料（`id`, `name`, `contentType`, `sizeBytes`, `sourceType`, `createdAt`）。
- 外部系統若需下載實體檔案，必須再呼叫 `GET /api/v1/attachments/{attachmentId}/signed-url` 換發限時簽章下載連結：
  - **預設有效期 (`ttlSeconds`)**：`900` 秒（15 分鐘）。
  - **允許範圍**：最短 `60` 秒、最長 `1800` 秒（30 分鐘）。
  - **下載建議標頭**：`Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`。
  - **外部連結 (`sourceType: "LINK"`)**：若原附件為 SharePoint / 內部雲端連結，回傳 `isExternalLink: true` 與原始 URL，由來源雲端權限系統自行驗證。

### 2.4 速率限制與稽核日誌
- **Rate Limiting**：預設每組 Token 每分鐘最多 `120` 次請求（Burst 上限 `30/sec`）；超過回傳 `429 Too Many Requests` 並附 `Retry-After` Header。
- **Audit Logging**：每次呼叫記錄 `timestamp`, `requestId`, `tokenId`（非明文）, `sourceIp`, `endpoint`, `employeeId`, `queryParams`, `httpStatus`, `resultCount`, `latencyMs`，保存至少 **180 天**。
- **TLS 要求**：僅允許 HTTPS（TLS 1.2+），拒絕明文 HTTP。

---

## 3. REST API 端點與標準 JSON 範例

**Base URL（預留）**：`https://api.arm.example.com/api/v1`  
**共用分頁回應信封 (`pagination`)**：

```json
{
  "page": 1,
  "pageSize": 50,
  "totalItems": 12,
  "totalPages": 1
}
```

### 3.1 查詢出差申請單
- **Endpoint**：`GET /api/v1/employees/{employeeId}/travel-requests`
- **Query 參數**：
  - `startDate`（選填，`YYYY-MM-DD`）：篩選 `startDate >= startDate`
  - `endDate`（選填，`YYYY-MM-DD`）：篩選 `startDate <= endDate`
  - `status`（選填，可逗號分隔多值）：`DRAFT` | `PENDING_APPROVAL` | `APPROVED` | `REJECTED` | `ACTIVE` | `REVISED` | `VOIDED`
  - `domain`（選填）：`BD` | `PRODUCT` | `OPS`
  - `page`（選填，預設 `1`）
  - `pageSize`（選填，預設 `50`，最大 `200`）
- **JSON 回應範例（200 OK）**：

```json
{
  "employeeId": "01990001",
  "employeeName": "Alice Lin",
  "data": [
    {
      "id": "trip-202612-001",
      "tripNo": "TR-202612-0001",
      "domain": "BD",
      "targetType": "CASE",
      "opportunityId": "opp-sample-001",
      "opportunityTitle": "智慧終端設備 - 首批導入專案",
      "activityId": "act-sample-001",
      "companyId": "comp-sample-001",
      "companyName": "範例科技股份有限公司 (Acme Tech Inc.)",
      "userId": "user-sample-001",
      "orgId": "org-sample-bu1-team1",
      "orgName": "Sales Dept A",
      "employeeId": "01990001",
      "deputyEmployeeId": "01990002",
      "tripCategory": { "code": "OVS", "label": "國外(Overseas)" },
      "reason": "赴廠區 A (SITE-A) 確認樣機驗收與交期",
      "startDate": "2026-12-28",
      "startTime": "08:30",
      "endDate": "2026-12-30",
      "endTime": "18:00",
      "advanceCurrency": { "code": "USD", "label": "USD" },
      "advanceAmount": 500,
      "budgetSerialNo": "BUD-2026-Q4-018",
      "itinerary": "Day1 前往廠區 A (SITE-A) 技術對接；Day2 驗收測試；Day3 返程",
      "departureLocation": { "code": "", "label": "台北" },
      "destinationLocation": { "code": "SITE-A", "label": "範例廠區 A (SITE-A)" },
      "approverUserIds": ["user-sample-mgr-001"],
      "approvedByUserIds": ["user-sample-mgr-001"],
      "approvalComment": "同意出差，請於返程兩週內完成報銷。",
      "approvedAt": "2026-12-24 14:20",
      "approvalHistory": [
        {
          "action": "SUBMIT",
          "actorUserId": "user-sample-001",
          "actorName": "Alice Lin",
          "comment": "送出廠區 A 驗收出差申請",
          "actedAt": "2026-12-24 10:05"
        },
        {
          "action": "APPROVE",
          "actorUserId": "user-sample-mgr-001",
          "actorName": "Bob Chen",
          "comment": "同意出差，請於返程兩週內完成報銷。",
          "actedAt": "2026-12-24 14:20"
        }
      ],
      "attachments": [
        {
          "id": "att-sample-001",
          "name": "SITE-A_驗收議程.pdf",
          "sourceType": "UPLOAD",
          "contentType": "application/pdf",
          "sizeBytes": 248320,
          "createdAt": "2026-12-24",
          "signedUrlEndpoint": "/api/v1/attachments/att-sample-001/signed-url"
        }
      ],
      "remark": "攜帶測試用治具兩組",
      "status": "APPROVED",
      "revisionNo": 1,
      "revisions": [],
      "voidReason": null,
      "createdAt": "2026-12-24",
      "updatedAt": "2026-12-24 14:20"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "totalItems": 1,
    "totalPages": 1
  }
}
```

### 3.2 查詢費用報銷單與匯率明細
- **Endpoint**：`GET /api/v1/employees/{employeeId}/expense-claims`
- **Query 參數**：
  - `startDate`（選填，`YYYY-MM-DD`）：篩選 `createdAt >= startDate`
  - `endDate`（選填，`YYYY-MM-DD`）：篩選 `createdAt <= endDate`
  - `status`（選填）：`DRAFT` | `SUBMITTED` | `REIMBURSED`
  - `page`, `pageSize`
- **JSON 回應範例（200 OK）**：

```json
{
  "employeeId": "01990001",
  "employeeName": "Alice Lin",
  "data": [
    {
      "id": "claim-202612-001",
      "travelRequestId": "trip-202612-001",
      "tripNo": "TR-202612-0001",
      "opportunityId": "opp-sample-001",
      "activityId": "act-sample-001",
      "companyId": "comp-sample-001",
      "companyName": "範例科技股份有限公司 (Acme Tech Inc.)",
      "userId": "user-sample-001",
      "orgId": "org-sample-bu1-team1",
      "employeeId": "01990001",
      "tripStartDateTime": "2026-12-28 08:30",
      "tripEndDateTime": "2026-12-30 18:00",
      "tripReason": "赴廠區 A (SITE-A) 確認樣機驗收與交期",
      "budgetSerialNo": "BUD-2026-Q4-018",
      "baseCurrency": "TWD",
      "exchangeRates": [
        {
          "id": "fx-usd-1",
          "currency": "USD",
          "rateToTwd": 32.15,
          "source": "BOT_SPOT_SELL",
          "rateDate": "2026-12-28",
          "note": "台灣銀行即期賣出（牌告日 2026-12-28）"
        },
        {
          "id": "fx-cny-1",
          "currency": "CNY",
          "rateToTwd": 4.42,
          "source": "EXCHANGE_SLIP",
          "rateDate": "2026-12-27",
          "note": "換匯水單編號 FX-20261227-08"
        }
      ],
      "items": [
        {
          "id": "expitem-1",
          "categoryId": "topt-exp-fare",
          "categoryLabel": "車資",
          "amount": 120,
          "currency": "CNY",
          "exchangeRate": 4.42,
          "twdAmount": 530,
          "description": "機場至廠區 A 來回交通費"
        },
        {
          "id": "expitem-2",
          "categoryId": "topt-exp-misc",
          "categoryLabel": "膳雜費",
          "amount": 100,
          "currency": "USD",
          "exchangeRate": 32.15,
          "twdAmount": 3215,
          "description": "三日差旅膳雜費"
        }
      ],
      "totalsByCurrency": {
        "CNY": 120,
        "USD": 100
      },
      "totalTwdAmount": 3745,
      "status": "SUBMITTED",
      "remark": "財務報銷單號 EXP-202612-8841，水單已浮貼送財務",
      "createdAt": "2026-12-31",
      "updatedAt": "2026-12-31 15:10"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "totalItems": 1,
    "totalPages": 1
  }
}
```

### 3.3 查詢商機／專案／營運支援
- **Endpoint**：`GET /api/v1/employees/{employeeId}/opportunities`
- **Query 參數**：
  - `domain`（選填）：`BD` | `PRODUCT` | `OPS`
  - `status`（選填，對應 Stage Outcome）：`OPEN` | `WON` | `LOST`
  - `startDate`（選填，`YYYY-MM-DD`）：篩選 `createdAt >= startDate` 或區間重疊
  - `endDate`（選填，`YYYY-MM-DD`）：篩選 `createdAt <= endDate`
  - `page`, `pageSize`
- **JSON 回應範例（200 OK）**：

```json
{
  "employeeId": "01990001",
  "employeeName": "Alice Lin",
  "data": [
    {
      "id": "opp-sample-001",
      "domain": "BD",
      "companyId": "comp-sample-001",
      "companyName": "範例科技股份有限公司 (Acme Tech Inc.)",
      "contactName": "David Lee",
      "userId": "user-sample-001",
      "orgId": "org-sample-bu1-team1",
      "stageId": "stage-5",
      "stageName": "Case Awarded",
      "stageOutcome": "WON",
      "title": "智慧終端設備 - 首批導入專案",
      "description": "",
      "currency": "USD",
      "amount": 10000,
      "monthlyQuantity": 20,
      "unitPrice": 500,
      "winProbability": 100,
      "productLineId": "prod-sample-001",
      "productLineName": "智慧終端設備",
      "expectedCloseDate": "2026-11-25",
      "createdAt": "2026-12-18",
      "closedAt": "2026-12-21",
      "schedules": {
        "stage-1": "2026-10-21",
        "stage-2": "2026-11-04",
        "stage-3": "2026-10-30",
        "stage-4": "2026-10-27",
        "stage-5": "2026-11-25"
      },
      "budgets": [],
      "tags": []
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "totalItems": 1,
    "totalPages": 1
  }
}
```

### 3.4 查詢活動紀錄
- **Endpoint**：`GET /api/v1/employees/{employeeId}/activities`
- **Query 參數**：
  - `startDate`（選填，`YYYY-MM-DD`）：篩選 `dueDate` 日期部份 `>= startDate`
  - `endDate`（選填，`YYYY-MM-DD`）：篩選 `dueDate` 日期部份 `<= endDate`
  - `status`（選填）：`COMPLETED` | `PENDING`
  - `opportunityId`（選填）：限定特定商機／專案／事件 ID
  - `page`, `pageSize`
- **JSON 回應範例（200 OK）**：

```json
{
  "employeeId": "01990001",
  "employeeName": "Alice Lin",
  "data": [
    {
      "id": "act-sample-001",
      "opportunityId": "opp-sample-001",
      "opportunityTitle": "智慧終端設備 - 首批導入專案",
      "userId": "user-sample-001",
      "type": "待辦任務",
      "description": "樣機驗證與交付進度確認",
      "dueDate": "2026-12-31 17:00",
      "isCompleted": false,
      "tags": []
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "totalItems": 1,
    "totalPages": 1
  }
}
```

### 3.5 查詢週月報
- **Endpoint**：`GET /api/v1/employees/{employeeId}/periodic-reports`
- **Query 參數**：
  - `startDate`（選填，`YYYY-MM-DD`）：篩選 `endDate >= startDate`
  - `endDate`（選填，`YYYY-MM-DD`）：篩選 `startDate <= endDate`
  - `periodType`（選填）：`week` | `month` | `custom`
  - `page`, `pageSize`
- **JSON 回應範例（200 OK）**：

```json
{
  "employeeId": "01990001",
  "employeeName": "Alice Lin",
  "data": [
    {
      "id": "rpt-2026-w52-01990001",
      "userId": "user-sample-001",
      "periodType": "week",
      "periodLabel": "2026-W52",
      "startDate": "2026-12-21",
      "endDate": "2026-12-27",
      "title": "W52 商機推進週報",
      "highlights": "完成 Acme Tech 智慧終端設備 20 台首批導入結案。",
      "keyDealsAndRisks": "100 台正式訂單待客戶驗證結果，預計 1/15 確認交期。",
      "nextSteps": "安排廠區 A (SITE-A) 驗收行程並跟進正式 P/O。",
      "createdAt": "2026-12-24 16:00",
      "updatedAt": "2026-12-24 17:15"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "totalItems": 1,
    "totalPages": 1
  }
}
```

### 3.6 換發限時附件下載連結
- **Endpoint**：`GET /api/v1/attachments/{attachmentId}/signed-url`
- **Query 參數**：
  - `ttlSeconds`（選填，整數 `60`–`1800`，預設 `900`）
- **JSON 回應範例（200 OK）**：

```json
{
  "attachmentId": "att-sample-001",
  "name": "SITE-A_驗收議程.pdf",
  "contentType": "application/pdf",
  "sizeBytes": 248320,
  "isExternalLink": false,
  "url": "https://storage.googleapis.com/<bucket-name>/travelAttachments/.../SITE-A_agenda.pdf?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Expires=900&X-Goog-Signature=...",
  "expiresAt": "2026-12-24T20:30:00+08:00",
  "ttlSeconds": 900
}
```

### 3.7 標準錯誤格式

```json
{
  "error": {
    "code": "EMPLOYEE_NOT_FOUND",
    "message": "找不到員工編號「999999」對應之人員帳號",
    "requestId": "req_01JGB7K2M9X8P3Q4R5S6T7U8V9"
  }
}
```

| HTTP 狀態碼 | `error.code` | 說明 |
| --- | --- | --- |
| `400` | `INVALID_PARAMETER` | 日期格式、狀態枚舉、分頁範圍或 `ttlSeconds` 不合法 |
| `401` | `UNAUTHORIZED` | 缺少或無效／過期的 Bearer Token |
| `403` | `IP_NOT_ALLOWED` / `INSUFFICIENT_SCOPE` | 來源 IP 不在白名單，或 Token 缺少對應 Scope |
| `404` | `EMPLOYEE_NOT_FOUND` / `ATTACHMENT_NOT_FOUND` | 查無指定工號或附件 ID |
| `429` | `RATE_LIMITED` | 超過呼叫頻率上限（請依 `Retry-After` 重試） |
| `500` | `INTERNAL_ERROR` | 伺服器內部錯誤 |

---

## 4. MCP Tool 定義（唯讀 JSON Schema）

以下 6 支工具供未來建置 MCP Server 對接 AI Agent 使用，全部標註 `readOnlyHint: true`、`destructiveHint: false`、`idempotentHint: true`。

```json
[
  {
    "name": "arm_get_travel_requests_by_employee",
    "description": "依員工編號查詢 ARM 出差申請單清單，支援日期區間、單據狀態、領域與分頁篩選。附件僅回傳中繼資料與 signedUrlEndpoint。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["employeeId"],
      "additionalProperties": false,
      "properties": {
        "employeeId": { "type": "string", "description": "員工編號（自動去空白轉大寫，例：01990001、EMP001）" },
        "startDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "出發起始日（含），YYYY-MM-DD" },
        "endDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "出發結束日（含），YYYY-MM-DD" },
        "status": {
          "type": "array",
          "items": { "type": "string", "enum": ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "ACTIVE", "REVISED", "VOIDED"] },
          "description": "單據狀態篩選（可多選）"
        },
        "domain": { "type": "string", "enum": ["BD", "PRODUCT", "OPS"] },
        "page": { "type": "integer", "minimum": 1, "default": 1 },
        "pageSize": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
      }
    }
  },
  {
    "name": "arm_get_expense_claims_by_employee",
    "description": "依員工編號查詢 ARM 費用報銷單，包含外幣對本地貨幣之匯率換算子表 (exchangeRates) 與費用明細 (items)。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["employeeId"],
      "additionalProperties": false,
      "properties": {
        "employeeId": { "type": "string", "description": "員工編號（自動去空白轉大寫）" },
        "startDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "endDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "status": { "type": "string", "enum": ["DRAFT", "SUBMITTED", "REIMBURSED"] },
        "page": { "type": "integer", "minimum": 1, "default": 1 },
        "pageSize": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
      }
    }
  },
  {
    "name": "arm_get_opportunities_by_employee",
    "description": "依員工編號查詢其負責之商機開發 (BD，金額單位 USD)、產品專案 (PRODUCT) 或營運支援 (OPS) 案件。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["employeeId"],
      "additionalProperties": false,
      "properties": {
        "employeeId": { "type": "string", "description": "員工編號（自動去空白轉大寫）" },
        "domain": { "type": "string", "enum": ["BD", "PRODUCT", "OPS"] },
        "status": { "type": "string", "enum": ["OPEN", "WON", "LOST"], "description": "對應階段結果 (Stage Outcome)" },
        "startDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "endDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "page": { "type": "integer", "minimum": 1, "default": 1 },
        "pageSize": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
      }
    }
  },
  {
    "name": "arm_get_activities_by_employee",
    "description": "依員工編號查詢活動紀錄與待辦任務，可依日期區間、完成狀態與關聯案件 ID 篩選。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["employeeId"],
      "additionalProperties": false,
      "properties": {
        "employeeId": { "type": "string", "description": "員工編號（自動去空白轉大寫）" },
        "startDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "endDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "status": { "type": "string", "enum": ["COMPLETED", "PENDING"] },
        "opportunityId": { "type": "string", "description": "限定單一商機／專案／營運支援 ID" },
        "page": { "type": "integer", "minimum": 1, "default": 1 },
        "pageSize": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
      }
    }
  },
  {
    "name": "arm_get_periodic_reports_by_employee",
    "description": "依員工編號查詢已存檔之週報、月報與自訂區間報告。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["employeeId"],
      "additionalProperties": false,
      "properties": {
        "employeeId": { "type": "string", "description": "員工編號（自動去空白轉大寫）" },
        "periodType": { "type": "string", "enum": ["week", "month", "custom"] },
        "startDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "endDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "page": { "type": "integer", "minimum": 1, "default": 1 },
        "pageSize": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
      }
    }
  },
  {
    "name": "arm_get_attachment_signed_url",
    "description": "依附件 ID 換發限時簽章下載連結（預設 900 秒逾期，最長 1800 秒）。禁止快取或對外公開。",
    "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true },
    "inputSchema": {
      "type": "object",
      "required": ["attachmentId"],
      "additionalProperties": false,
      "properties": {
        "attachmentId": { "type": "string", "description": "出差申請單回傳之 attachments[].id" },
        "ttlSeconds": { "type": "integer", "minimum": 60, "maximum": 1800, "default": 900 }
      }
    }
  }
]
```

### MCP Tool 回傳格式慣例
- 成功時回傳 `content: [{ "type": "text", "text": "<JSON String>" }]`，其 JSON 結構與第 3 節對應 REST API 完全一致。
- 失敗時回傳 `isError: true`，並於 `content[0].text` 回傳第 3.7 節標準 `error` 物件。
