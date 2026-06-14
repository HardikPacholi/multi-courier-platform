import { z } from 'zod';
import { SUPPORTED_COURIERS } from '../config';

const addressSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email().optional().or(z.literal('')),
  mobile: z.string().min(10, 'Mobile must be at least 10 digits'),
  address: z.string().min(1, 'Address is required'),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State is required'),
  pincode: z.string().min(5, 'Pincode must be at least 5 characters'),
  country: z.string().optional(),
  addressType: z.string().optional(),
});

const itemSchema = z.object({
  description: z.string().min(1, 'Item description is required'),
  quantity: z.number().int().positive('Quantity must be positive'),
  weight: z.number().positive('Weight must be positive'),
  length: z.number().positive().optional(),
  breadth: z.number().positive().optional(),
  height: z.number().positive().optional(),
  declaredValue: z.number().nonnegative('Declared value must be non-negative'),
  collectableValue: z.number().nonnegative().optional(),
  hsn: z.string().optional(),
  sku: z.string().optional(),
});

export const createOrderSchema = z.object({
  order_id: z.string().min(1, 'order_id is required'),
  courier_partner: z.enum(SUPPORTED_COURIERS, {
    errorMap: () => ({
      message: `courier_partner must be one of: ${SUPPORTED_COURIERS.join(', ')}`,
    }),
  }),
  service_type: z.string().optional(),
  pay_mode: z.enum(['COD', 'PPD', 'PREPAID'], {
    errorMap: () => ({ message: 'pay_mode must be COD, PPD, or PREPAID' }),
  }),
  shipper: addressSchema,
  consignee: addressSchema,
  return_address: addressSchema.optional(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
  invoice_number: z.string().optional(),
  invoice_date: z.string().optional(),
  invoice_value: z.number().nonnegative().optional(),
});

export const bulkOrderSchema = z.object({
  orders: z
    .array(createOrderSchema)
    .min(1, 'At least one order is required')
    .max(100, 'Maximum 100 orders per batch'),
});

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
export type BulkOrderDto = z.infer<typeof bulkOrderSchema>;

export function mapDtoToCreateOrderRequest(dto: CreateOrderDto) {
  return {
    orderId: dto.order_id,
    courierPartner: dto.courier_partner,
    serviceType: dto.service_type,
    payMode: dto.pay_mode,
    shipper: {
      name: dto.shipper.name,
      email: dto.shipper.email,
      mobile: dto.shipper.mobile,
      address: dto.shipper.address,
      city: dto.shipper.city,
      state: dto.shipper.state,
      pincode: dto.shipper.pincode,
      country: dto.shipper.country,
      addressType: dto.shipper.addressType,
    },
    consignee: {
      name: dto.consignee.name,
      email: dto.consignee.email,
      mobile: dto.consignee.mobile,
      address: dto.consignee.address,
      city: dto.consignee.city,
      state: dto.consignee.state,
      pincode: dto.consignee.pincode,
      country: dto.consignee.country,
      addressType: dto.consignee.addressType,
    },
    returnAddress: dto.return_address
      ? {
          name: dto.return_address.name,
          email: dto.return_address.email,
          mobile: dto.return_address.mobile,
          address: dto.return_address.address,
          city: dto.return_address.city,
          state: dto.return_address.state,
          pincode: dto.return_address.pincode,
          country: dto.return_address.country,
          addressType: dto.return_address.addressType,
        }
      : undefined,
    items: dto.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      weight: item.weight,
      length: item.length,
      breadth: item.breadth,
      height: item.height,
      declaredValue: item.declaredValue,
      collectableValue: item.collectableValue,
      hsn: item.hsn,
      sku: item.sku,
    })),
    invoiceNumber: dto.invoice_number,
    invoiceDate: dto.invoice_date,
    invoiceValue: dto.invoice_value,
  };
}
