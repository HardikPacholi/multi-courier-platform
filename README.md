# Multi-Courier Integration Platform

A production-quality backend service that provides a **unified, courier-agnostic REST API** for e-commerce logistics. Integrates with UrbaneBolt (UAT) as the first real courier and includes a MockCourier adapter to demonstrate plug-in extensibility.

## Features

- **Unified API** — Single set of endpoints; consumers pass `courier_partner` only
- **Pluggable architecture** — Add new couriers without changing controllers, DTOs, or business logic
- **Order persistence** — Full audit trail (request/response payloads, AWB, status)
- **Append-only tracking history** — Every status update recorded with timestamp
- **Bulk processing** — Up to 100 orders, concurrent background processing, partial success
- **Idempotency** — Duplicate `order_id` submissions do not create duplicate shipments
- **Normalized errors** — Consistent error shape across all endpoints
- **Retry with backoff** — Configurable retries for courier 5xx/timeout/network failures
- **Auto re-auth** — Token refresh and one retry on courier auth failures

## Tech Stack

- **Runtime:** Node.js 20+ / TypeScript
- **Framework:** Express 5
- **Database:** SQLite (default) via Prisma ORM
- **Validation:** Zod
- **HTTP Client:** Axios with axios-retry
- **Concurrency:** p-queue for bulk order processing
- **Logging:** Winston

## Quick Start

### Prerequisites

- Node.js 20 or higher
- npm 9+

### Setup

```bash
# Clone the repository
git clone <your-github-repo-url>
cd multi-courier-platform

# Install dependencies
npm install

# Copy environment file and configure
cp .env.example .env

# Initialize database
npm run db:push

# Start development server
npm run dev
```

The server starts at `http://localhost:3000`.

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `NODE_ENV` | Environment | `development` |
| `DATABASE_URL` | SQLite/PostgreSQL connection | `file:./dev.db` |
| `HTTP_TIMEOUT_MS` | Courier HTTP timeout | `30000` |
| `HTTP_RETRY_COUNT` | Max retry attempts | `3` |
| `HTTP_RETRY_DELAY_MS` | Base retry delay | `1000` |
| `BULK_CONCURRENCY` | Parallel bulk order workers | `10` |
| `BULK_MAX_ORDERS` | Max orders per bulk request | `100` |
| `URBANEBOLT_BASE_URL` | UrbaneBolt UAT base URL | `https://uat.urbanebolt.in` |
| `URBANEBOLT_USERNAME` | UrbaneBolt API username | — |
| `URBANEBOLT_PASSWORD` | UrbaneBolt API password | — |
| `URBANEBOLT_CUSTOMER_CODE` | Customer code for manifest | `UEBCUS0008` |
| `MOCK_COURIER_ENABLED` | Enable mock courier adapter | `true` |

> **Note:** UrbaneBolt credentials are provided by their integration team. The assignment API docs include sample UAT credentials. Set these in `.env` for live UrbaneBolt testing.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check + supported couriers |
| `POST` | `/api/v1/orders` | Create a single shipment |
| `POST` | `/api/v1/orders/bulk` | Bulk create (up to 100 orders) |
| `GET` | `/api/v1/orders/{order_id}` | Get order details |
| `GET` | `/api/v1/orders/{order_id}/track` | Track shipment |
| `POST` | `/api/v1/orders/{order_id}/cancel` | Cancel shipment |
| `GET` | `/api/v1/batches/{batch_id}` | Poll bulk batch status |

### Supported Courier Partners

- `urbanebolt` — UrbaneBolt UAT integration
- `mockcourier` — In-memory mock for local/demo testing

## Example Request

```bash
curl -X POST http://localhost:3000/api/v1/orders \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "ORD-001",
    "courier_partner": "mockcourier",
    "pay_mode": "PPD",
    "shipper": {
      "name": "Acme Store",
      "mobile": "9876543210",
      "address": "123 Warehouse Lane",
      "city": "Gurgaon",
      "state": "Haryana",
      "pincode": "122001"
    },
    "consignee": {
      "name": "John Doe",
      "mobile": "9123456780",
      "address": "456 Customer Street",
      "city": "Delhi",
      "state": "Delhi",
      "pincode": "110001"
    },
    "items": [{
      "description": "Books",
      "quantity": 1,
      "weight": 1.5,
      "declaredValue": 500
    }]
  }'
```

See [examples/curl-examples.sh](examples/curl-examples.sh) for all endpoint examples.

## Error Response Format

All errors follow this normalized shape:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "order_id", "message": "order_id is required" }
    ],
    "supportedCouriers": ["urbanebolt", "mockcourier"],
    "requestId": "uuid"
  }
}
```

### Error Codes

| Code | HTTP | Description |
|------|------|-------------|
| `VALIDATION_ERROR` | 400 | Invalid request payload |
| `UNKNOWN_COURIER` | 400 | Unsupported courier_partner |
| `ORDER_NOT_FOUND` | 404 | Order does not exist |
| `DUPLICATE_ORDER` | 409 | order_id already exists |
| `COURIER_CLIENT_ERROR` | 502 | Courier rejected request (4xx) |
| `COURIER_SERVER_ERROR` | 503 | Courier unavailable (5xx) |
| `COURIER_AUTH_ERROR` | 502 | Courier auth failure |
| `COURIER_TIMEOUT` | 504 | Courier request timeout |
| `COURIER_NETWORK_ERROR` | 503 | Network failure reaching courier |

## Bulk Processing Design

`POST /api/v1/orders/bulk` returns **HTTP 202** immediately with a `batch_id`. Orders are processed concurrently in the background (default concurrency: 10).

**Trade-offs:**
- **Pros:** HTTP request stays responsive; supports mixed courier partners; partial success is natural
- **Cons:** Clients must poll `GET /api/v1/batches/{batch_id}` for final results

**Idempotency:** If the same `order_id` is submitted again (in bulk or single create), existing non-failed orders are skipped (bulk) or rejected with 409 (single).

## How to Add a New Courier

Adding a courier (e.g., Delhivery) requires **zero changes** to controllers, routes, DTOs, or services:

1. **Create adapter** — Implement `CourierAdapter` interface in `src/couriers/delhivery/DelhiveryAdapter.ts`:

```typescript
import { CourierAdapter, CreateOrderRequest, CreateOrderResult, ... } from '../types';

export class DelhiveryAdapter implements CourierAdapter {
  readonly partnerId = 'delhivery';

  async createOrder(request: CreateOrderRequest): Promise<CreateOrderResult> { ... }
  async trackShipment(awbNumber: string): Promise<TrackingResult> { ... }
  async cancelOrder(awbNumber: string): Promise<CancelOrderResult> { ... }
}
```

2. **Register adapter** — Add one line in `src/couriers/index.ts`:

```typescript
courierRegistry.register(new DelhiveryAdapter());
```

3. **Add config** — Add env vars in `.env.example` and `src/config/index.ts`

4. **Update supported list** — Add `'delhivery'` to `SUPPORTED_COURIERS` in config

That's it. No controller, route, DTO, or service changes needed.

## Testing

```bash
# Type check
npm run lint

# Run unit/integration tests
npm test

# Manual testing with curl
chmod +x examples/curl-examples.sh
./examples/curl-examples.sh

# Import Postman collection
# File: postman/Multi-Courier-API.postman_collection.json
```

## Project Structure

```
src/
├── config/           # Environment configuration
├── controllers/      # HTTP request handlers
├── couriers/         # Pluggable courier adapters
│   ├── urbanebolt/   # UrbaneBolt integration
│   └── mock/         # Mock courier (bonus)
├── db/               # Prisma client
├── dto/              # Request validation schemas
├── errors/           # Normalized error types
├── middleware/       # Express middleware
├── repositories/     # Database access layer
├── services/         # Business logic
└── utils/            # HTTP client, logger
```

## Assumptions

1. **Single item per manifest** — UrbaneBolt manifest accepts one shipment per array entry; multi-item orders use the first item's dimensions with aggregated quantity
2. **Cancellation window** — Only orders in `CREATED` or `PENDING` status can be cancelled
3. **SQLite for local dev** — Production can switch to PostgreSQL by changing `DATABASE_URL` and Prisma provider
4. **Background bulk processing** — In-process queue (p-queue); for production scale, replace with Redis/BullMQ
5. **UrbaneBolt credentials** — Must be obtained from UrbaneBolt integration team for UAT/production

## Documentation

- [DESIGN.md](DESIGN.md) — Architecture, patterns, schema, trade-offs
- [Postman Collection](postman/Multi-Courier-API.postman_collection.json)
- [cURL Examples](examples/curl-examples.sh)

## License

MIT
