#!/usr/bin/env bash

BASE_URL="${BASE_URL:-http://localhost:3000/api/v1}"

echo "=== Health Check ==="
curl -s "${BASE_URL%/api/v1}/health" | jq .

echo -e "\n=== Create Order (Mock Courier) ==="
curl -s -X POST "$BASE_URL/orders" \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "ORD-001",
    "courier_partner": "mockcourier",
    "pay_mode": "PPD",
    "service_type": "SDD",
    "shipper": {
      "name": "Acme Store",
      "email": "shipper@acme.com",
      "mobile": "9876543210",
      "address": "123 Warehouse Lane",
      "city": "Gurgaon",
      "state": "Haryana",
      "pincode": "122001",
      "country": "INDIA",
      "addressType": "Seller"
    },
    "consignee": {
      "name": "John Doe",
      "email": "john@example.com",
      "mobile": "9123456780",
      "address": "456 Customer Street",
      "city": "Delhi",
      "state": "Delhi",
      "pincode": "110001",
      "country": "INDIA",
      "addressType": "Home"
    },
    "items": [
      {
        "description": "Books",
        "quantity": 1,
        "weight": 1.5,
        "length": 20,
        "breadth": 15,
        "height": 10,
        "declaredValue": 500
      }
    ],
    "invoice_number": "INV-001",
    "invoice_value": 500
  }' | jq .

echo -e "\n=== Get Order ==="
curl -s "$BASE_URL/orders/ORD-001" | jq .

echo -e "\n=== Track Order ==="
curl -s "$BASE_URL/orders/ORD-001/track" | jq .

echo -e "\n=== Cancel Order ==="
curl -s -X POST "$BASE_URL/orders/ORD-001/cancel" | jq .

echo -e "\n=== Bulk Create Orders ==="
curl -s -X POST "$BASE_URL/orders/bulk" \
  -H "Content-Type: application/json" \
  -d '{
    "orders": [
      {
        "order_id": "BULK-001",
        "courier_partner": "mockcourier",
        "pay_mode": "COD",
        "shipper": {
          "name": "Acme Store",
          "mobile": "9876543210",
          "address": "123 Warehouse Lane",
          "city": "Gurgaon",
          "state": "Haryana",
          "pincode": "122001"
        },
        "consignee": {
          "name": "Customer One",
          "mobile": "9123456780",
          "address": "456 Street",
          "city": "Delhi",
          "state": "Delhi",
          "pincode": "110001"
        },
        "items": [{ "description": "Item A", "quantity": 1, "weight": 1, "declaredValue": 100 }]
      },
      {
        "order_id": "BULK-002",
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
          "name": "Customer Two",
          "mobile": "9123456781",
          "address": "789 Avenue",
          "city": "Mumbai",
          "state": "Maharashtra",
          "pincode": "400001"
        },
        "items": [{ "description": "Item B", "quantity": 2, "weight": 2, "declaredValue": 200 }]
      }
    ]
  }' | jq .

echo -e "\n=== Poll Batch Status (replace BATCH_ID) ==="
echo "curl -s $BASE_URL/batches/<BATCH_ID> | jq ."

echo -e "\n=== Create Order (UrbaneBolt - requires valid credentials) ==="
curl -s -X POST "$BASE_URL/orders" \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "UB-TEST-001",
    "courier_partner": "urbanebolt",
    "pay_mode": "COD",
    "service_type": "SDD",
    "shipper": {
      "name": "Rohit Athaley",
      "email": "bhopal@mbdgroup.com",
      "mobile": "9425018023",
      "address": "HOLY FAITH INTERNATIONAL P LTD, Plot No.l37-138-139 Sector-I",
      "city": "Govindpura",
      "state": "BHOPAL",
      "pincode": "122017",
      "country": "INDIA",
      "addressType": "Seller"
    },
    "consignee": {
      "name": "Satyam Convent School",
      "email": "TEST2@AIL.COM",
      "mobile": "8320226438",
      "address": "Plot No. 26-27, Om Nagar Society, Surat",
      "city": "Surat",
      "state": "GUJRAT",
      "pincode": "122001",
      "country": "INDIA",
      "addressType": "Home"
    },
    "items": [
      {
        "description": "BOOKS",
        "quantity": 1,
        "weight": 1.1,
        "length": 12,
        "breadth": 10,
        "height": 10,
        "declaredValue": 100,
        "collectableValue": 1
      }
    ],
    "invoice_number": "INV0002",
    "invoice_date": "2024-10-02",
    "invoice_value": 10
  }' | jq .
