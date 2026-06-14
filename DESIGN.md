# Design Document — Multi-Courier Integration Platform

## 1. Overview

This system provides a unified logistics API for an e-commerce platform that integrates with multiple courier partners. Consumers (order management system, frontend) interact with a single REST API and specify only a `courier_partner` identifier. The platform handles authentication, payload transformation, persistence, error normalization, and retry logic internally.

## 2. Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     API Consumers (OMS, Frontend)                │
└───────────────────────────────┬─────────────────────────────────┘
                                │ Unified REST API
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  Controllers  →  Services  →  CourierRegistry  →  Adapters     │
│       │              │                              │    │       │
│       │              └────────── Repository ────────┘    │       │
│       │                         │                        │       │
│       ▼                         ▼                        ▼       │
│  Validation (Zod)          Database (Prisma)     UrbaneBolt API  │
│  Error Middleware                                  MockCourier   │
└─────────────────────────────────────────────────────────────────┘
```

### Layer Responsibilities

| Layer | Responsibility |
|-------|----------------|
| **Controllers** | HTTP I/O, delegate to services |
| **Services** | Business logic, idempotency, orchestration |
| **Repositories** | Database CRUD, tracking history |
| **CourierRegistry** | Adapter lookup by partner ID |
| **Adapters** | Courier-specific API calls and payload mapping |
| **Middleware** | Validation, error normalization, request IDs |

## 3. Design Pattern: Strategy + Registry

### Why Strategy Pattern?

Each courier partner has different APIs, authentication flows, payload schemas, and status codes. The **Strategy Pattern** encapsulates each courier's behavior behind a common `CourierAdapter` interface:

```typescript
interface CourierAdapter {
  partnerId: string;
  createOrder(request: CreateOrderRequest): Promise<CreateOrderResult>;
  trackShipment(awbNumber: string): Promise<TrackingResult>;
  cancelOrder(awbNumber: string): Promise<CancelOrderResult>;
}
```

### Why Registry Pattern?

A **Registry** (`CourierRegistry`) maps partner identifiers to adapter instances at startup. Services resolve the correct adapter at runtime:

```typescript
const adapter = courierRegistry.get(request.courierPartner);
const result = await adapter.createOrder(request);
```

### Extensibility Guarantee

Adding Delhivery tomorrow requires:
1. New adapter class implementing `CourierAdapter`
2. One registration line in `registerCouriers()`
3. Config env vars

**No changes** to controllers, routes, DTOs, services, or existing adapters.

## 4. Database Schema

### Order Table
Stores every shipment with full audit trail.

| Column | Type | Purpose |
|--------|------|---------|
| `id` | UUID | Internal primary key |
| `orderId` | String (unique) | Business order ID from consumer |
| `courierPartner` | String | Which courier handled this |
| `courierOrderId` | String? | Partner's order reference |
| `awbNumber` | String? | Air Waybill / tracking number |
| `status` | Enum | Normalized shipment status |
| `requestPayload` | JSON text | Full payload sent to courier |
| `responsePayload` | JSON text | Full response from courier |
| `errorMessage` | String? | Failure reason if applicable |

### TrackingEvent Table (Append-Only)
Every status update is recorded — never updated or deleted.

| Column | Type | Purpose |
|--------|------|---------|
| `orderId` | FK → Order | Parent order |
| `status` | Enum | Normalized status |
| `courierStatus` | String | Raw courier status text |
| `location` | String? | Scan location |
| `rawPayload` | JSON text | Full courier response for this event |
| `createdAt` | DateTime | When event was recorded |

### Batch / BatchItem Tables
Track bulk processing jobs and per-order outcomes.

## 5. Bulk Processing Design

### Approach: Async with Batch ID (HTTP 202)

```
Client ──POST /orders/bulk──▶ Server
                                  │
                                  ├── Create Batch record (PENDING)
                                  ├── Return batch_id immediately (202)
                                  └── Background: p-queue processes orders concurrently
                                           │
Client ──GET /batches/{id}──▶ Poll for COMPLETED status + per-order results
```

### Configuration
- `BULK_CONCURRENCY=10` — Max parallel courier API calls
- `BULK_MAX_ORDERS=100` — Hard limit per request

### Partial Success
Each order in a batch has independent status: `SUCCESS`, `FAILED`, or `SKIPPED` (duplicate). Batch status becomes `PARTIALLY_COMPLETED` when some succeed and some fail.

### Idempotency
- **Single create:** Duplicate `order_id` → HTTP 409
- **Bulk create:** Duplicate `order_id` → `SKIPPED` with reason, no duplicate shipment

### Trade-offs

| Decision | Pros | Cons |
|----------|------|------|
| Async (202 + poll) | Responsive HTTP; scales to 100 orders | Client must poll; no real-time streaming |
| In-process queue (p-queue) | Simple, no Redis dependency | Not durable across restarts; single-instance only |
| Per-order error isolation | 95/100 success is usable | Client must handle mixed results |

**Production upgrade path:** Replace p-queue with BullMQ + Redis for durable, distributed job processing.

## 6. Error Handling Strategy

### Layered Error Mapping

```
Courier raw error → Adapter maps to AppError → Middleware formats response
```

- **Validation (Zod):** HTTP 400 with field-level `details[]`
- **Unknown courier:** HTTP 400 with `supportedCouriers[]`
- **Courier 4xx:** Mapped to `COURIER_CLIENT_ERROR` (502) — raw courier error never leaked
- **Courier 5xx/timeout/network:** Retry with exponential backoff, then `COURIER_SERVER_ERROR` / `COURIER_TIMEOUT`
- **Auth failure:** Auto re-authenticate + one retry

### Logging
Every failure logs: `order_id`, `courier_partner`, `request_id`, `error_type`, stack trace.

## 7. UrbaneBolt Integration

Maps to UrbaneBolt UAT APIs:

| Operation | UrbaneBolt Endpoint |
|-----------|---------------------|
| Auth | `POST /api/v1/auth/getToken/` |
| Create | `POST /api/v1/services/manifest/` |
| Track | `GET /api/v1/services/tracking-pub/?awb=` |
| Cancel | `POST /api/v1/services/cancel/` |

The adapter transforms our normalized `CreateOrderRequest` into UrbaneBolt's manifest schema (shipper/consignee/return address fields, dimensions, pay mode, etc.) and maps courier statuses to our normalized enum.

## 8. MockCourier (Bonus)

Demonstrates plug-in architecture without external dependencies. Stores shipments in-memory, simulates latency, and supports failure testing via `order_id` prefix `FAIL-`.

## 9. Key Trade-offs Summary

1. **SQLite vs PostgreSQL** — SQLite for zero-config local dev; Prisma makes PostgreSQL migration trivial
2. **Sync vs async bulk** — Chose async for responsiveness at 100 orders
3. **In-process vs distributed queue** — In-process for simplicity; documented upgrade path
4. **Normalized status enum** — Loses courier-specific granularity but enables cross-courier reporting
5. **Full payload persistence** — Storage cost vs debugging/audit value (chose audit)

## 10. Future Enhancements

- Webhook callbacks for batch completion instead of polling
- Redis-backed job queue for horizontal scaling
- Circuit breaker per courier partner
- Rate limiting per courier API quota
- PostgreSQL with read replicas for tracking queries
