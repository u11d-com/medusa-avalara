import { ICacheService, Logger } from "@medusajs/framework/types";
import { AvalaraPluginOptions } from "../types";

export const createLogger = (): Logger =>
  ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  } as unknown as Logger);

export const createCache = (
  entries: Record<string, unknown> = {}
): ICacheService => {
  const store = new Map<string, unknown>(Object.entries(entries));
  return {
    get: jest.fn(async (key: string) => (store.has(key) ? store.get(key) : null)),
    set: jest.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    invalidate: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  } as unknown as ICacheService;
};

export const baseOptions = (): AvalaraPluginOptions => ({
  accountId: 123,
  licenseKey: "test-license-key",
  environment: "sandbox",
  companyCode: "DEFAULT",
  companyId: 456,
  defaultTaxCode: "P0000000",
  shippingTaxCode: "FR020100",
});

export const usAddress = {
  address_1: "512 S Mangum St",
  address_2: "Ste 100",
  city: "Durham",
  province_code: "nc",
  postal_code: "27701",
  country_code: "us",
};

export const itemLine = (
  id: string,
  productId: string,
  unitPrice: number,
  quantity: number,
  currency = "usd"
) =>
  ({
    line_item: {
      id,
      product_id: productId,
      unit_price: unitPrice,
      quantity,
      currency_code: currency,
    },
    rates: [{ id: `rate_${id}`, name: "Default", code: "DEF", rate: 0 }],
  } as any);

export const shippingLine = (id: string, unitPrice: number, currency = "usd") =>
  ({
    shipping_line: {
      id,
      shipping_option_id: `so_${id}`,
      unit_price: unitPrice,
      currency_code: currency,
    },
    rates: [{ id: `rate_${id}`, name: "Default", code: "DEF", rate: 0 }],
  } as any);
