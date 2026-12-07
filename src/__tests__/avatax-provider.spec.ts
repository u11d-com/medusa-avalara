import { DocumentType } from "avatax/lib/enums";
import { AvataxTaxProvider } from "../providers/avatax/service";
import { getAvalaraTaxIncludedCacheKey } from "../utils";
import {
  baseOptions,
  createCache,
  createLogger,
  itemLine,
  shippingLine,
  usAddress,
} from "./helpers";

const createProvider = (
  cacheEntries: Record<string, unknown> = {},
  options = baseOptions()
) => {
  const provider = new AvataxTaxProvider(
    { logger: createLogger(), cache: createCache(cacheEntries) } as any,
    options
  );
  const createTransaction = jest.fn();
  (provider as any).client = { createTransaction };
  return { provider, createTransaction };
};

const items = [itemLine("item_1", "prod_1", 10, 1)];
const shipping = [shippingLine("ship_1", 5)];

describe("AvataxTaxProvider", () => {
  it("uses the avalara identifier", () => {
    const { provider } = createProvider();
    expect(provider.getIdentifier()).toBe("avalara");
  });

  it("validates options on construction", () => {
    expect(() =>
      createProvider({}, { ...baseOptions(), environment: "dev" as any })
    ).toThrow("Invalid AvaTax environment");
  });

  it("defaults the shipping tax code to FR020100", () => {
    const options = { ...baseOptions(), shippingTaxCode: undefined };
    createProvider({}, options);
    expect(options.shippingTaxCode).toBe("FR020100");
  });

  it("returns nothing for an empty cart", async () => {
    const { provider, createTransaction } = createProvider();
    await expect(
      provider.getTaxLines([], [], { address: usAddress } as any)
    ).resolves.toEqual([]);
    expect(createTransaction).not.toHaveBeenCalled();
  });

  it.each([
    ["no address", undefined],
    ["no postal code", { ...usAddress, postal_code: undefined }],
    ["a US address without a state", { ...usAddress, province_code: undefined }],
  ])(
    "returns zero-rate lines without calling AvaTax for %s",
    async (_, address) => {
      const { provider, createTransaction } = createProvider();
      const lines = await provider.getTaxLines(items, shipping, {
        address,
      } as any);

      expect(createTransaction).not.toHaveBeenCalled();
      expect(lines).toEqual([
        expect.objectContaining({ line_item_id: "item_1", rate: 0 }),
        expect.objectContaining({ shipping_line_id: "ship_1", rate: 0 }),
      ]);
    }
  );

  it("accepts a non-US address without a province", async () => {
    const { provider, createTransaction } = createProvider();
    createTransaction.mockResolvedValue({ lines: [] });

    await provider.getTaxLines(items, [], {
      address: { city: "Berlin", postal_code: "10115", country_code: "de" },
    } as any);

    expect(createTransaction).toHaveBeenCalledTimes(1);
  });

  it("skips AvaTax when the region prices include tax", async () => {
    const { provider, createTransaction } = createProvider({
      [getAvalaraTaxIncludedCacheKey("us")]: true,
    });

    const lines = await provider.getTaxLines(items, shipping, {
      address: usAddress,
    } as any);

    expect(createTransaction).not.toHaveBeenCalled();
    expect(lines.every((line) => line.rate === 0)).toBe(true);
  });

  it("sends a SalesOrder to AvaTax and maps the result", async () => {
    const { provider, createTransaction } = createProvider();
    createTransaction.mockResolvedValue({
      lines: [
        {
          lineNumber: "item_1",
          itemCode: "prod_1",
          taxCode: "P0000000",
          taxCalculated: 0.75,
          taxableAmount: 10,
        },
        {
          lineNumber: "ship_1",
          itemCode: "so_ship_1",
          taxCode: "FR020100",
          taxCalculated: 0,
          taxableAmount: 0,
        },
      ],
    });

    const lines = await provider.getTaxLines(items, shipping, {
      address: usAddress,
    } as any);

    const { model } = createTransaction.mock.calls[0][0];
    expect(model.type).toBe(DocumentType.SalesOrder);
    expect(model.lines).toHaveLength(2);
    expect(lines).toEqual([
      expect.objectContaining({ line_item_id: "item_1", rate: 7.5 }),
      expect.objectContaining({ shipping_line_id: "ship_1", rate: 0 }),
    ]);
  });
});
