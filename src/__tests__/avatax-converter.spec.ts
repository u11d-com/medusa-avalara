import { DocumentType } from "avatax/lib/enums";
import { AvataxConverter } from "../services/avatax-converter";
import {
  getAvalaraCustomerCacheKey,
  getAvalaraLocationCacheKey,
  getAvalaraProductCacheKey,
  getAvalaraTaxIncludedCacheKey,
} from "../utils";
import {
  baseOptions,
  createCache,
  createLogger,
  itemLine,
  shippingLine,
  usAddress,
} from "./helpers";

const context = (overrides: Record<string, unknown> = {}) =>
  ({
    address: { ...usAddress },
    customer: { id: "cus_1", email: "buyer@example.com", customer_groups: [] },
    ...overrides,
  } as any);

const warehouse = {
  locationCode: "WH-NC",
  address: {
    line1: "1 Warehouse Rd",
    city: "Raleigh",
    region: "NC",
    country: "US",
    postalCode: "27601",
  },
};

describe("AvataxConverter.toTransactionModel", () => {
  it("builds a SalesOrder with items, shipping and single-location address", async () => {
    const converter = new AvataxConverter(
      createCache({
        [getAvalaraProductCacheKey("prod_1")]: {
          tax_code: "PC040100",
          title: "T-shirt",
        },
      }),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 3)],
      [shippingLine("ship_1", 5)],
      context(),
      DocumentType.SalesOrder
    );

    expect(model.type).toBe(DocumentType.SalesOrder);
    expect(model.companyCode).toBe("DEFAULT");
    expect(model.customerCode).toBe("cus_1");
    expect(model.email).toBe("buyer@example.com");
    expect(model.code).toEqual(expect.any(String));
    expect(model.lines).toEqual([
      expect.objectContaining({
        number: "item_1",
        quantity: 3,
        amount: 30,
        itemCode: "prod_1",
        taxCode: "PC040100",
        description: "T-shirt",
        taxIncluded: false,
      }),
      expect.objectContaining({
        number: "ship_1",
        quantity: 1,
        amount: 5,
        itemCode: "so_ship_1",
        taxCode: "FR020100",
        description: "Shipping",
      }),
    ]);
    expect(model.addresses).toEqual({
      singleLocation: {
        line1: "512 S Mangum St",
        line2: "Ste 100",
        city: "Durham",
        region: "nc",
        country: "US",
        postalCode: "27701",
      },
    });
  });

  it("sets the transaction currency from the cart lines", async () => {
    const converter = new AvataxConverter(
      createCache(),
      createLogger(),
      baseOptions()
    );

    const eur = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1, "eur")],
      [],
      context(),
      DocumentType.SalesOrder
    );
    expect(eur.currencyCode).toBe("EUR");

    const shippingOnly = await converter.toTransactionModel(
      [],
      [shippingLine("ship_1", 5, "cad")],
      context(),
      DocumentType.SalesOrder
    );
    expect(shippingOnly.currencyCode).toBe("CAD");
  });

  it("uses the order id as the document code for SalesInvoice", async () => {
    const converter = new AvataxConverter(
      createCache(),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1)],
      [],
      context(),
      DocumentType.SalesInvoice,
      "order_123"
    );

    expect(model.type).toBe(DocumentType.SalesInvoice);
    expect(model.code).toBe("order_123");
  });

  it("falls back to the default tax code and GUEST customer", async () => {
    const converter = new AvataxConverter(
      createCache(),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1)],
      [],
      context({ customer: undefined }),
      DocumentType.SalesOrder
    );

    expect(model.customerCode).toBe("GUEST");
    expect(model.email).toBeUndefined();
    expect(model.lines[0].taxCode).toBe("P0000000");
    expect(model.lines[0].description).toBe("Product prod_1");
  });

  it("throws when no tax code is available", async () => {
    const converter = new AvataxConverter(createCache(), createLogger(), {
      ...baseOptions(),
      defaultTaxCode: undefined,
    });

    await expect(
      converter.toTransactionModel(
        [itemLine("item_1", "prod_1", 10, 1)],
        [],
        context(),
        DocumentType.SalesOrder
      )
    ).rejects.toThrow("No tax code found for product prod_1");
  });

  it("throws when a line item has no quantity", async () => {
    const converter = new AvataxConverter(
      createCache(),
      createLogger(),
      baseOptions()
    );

    await expect(
      converter.toTransactionModel(
        [itemLine("item_1", "prod_1", 10, 0)],
        [],
        context(),
        DocumentType.SalesOrder
      )
    ).rejects.toThrow("missing unit price");
  });

  it("applies the customer's entity use code and tax-included flag", async () => {
    const converter = new AvataxConverter(
      createCache({
        [getAvalaraCustomerCacheKey("cus_1")]: { entity_use_code: "E" },
        [getAvalaraTaxIncludedCacheKey("us")]: true,
      }),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1)],
      [shippingLine("ship_1", 5)],
      context(),
      DocumentType.SalesOrder
    );

    expect(model.entityUseCode).toBe("E");
    model.lines.forEach((line) => {
      expect(line.entityUseCode).toBe("E");
      expect(line.taxIncluded).toBe(true);
    });
  });

  it("uses a province-level stock location as shipFrom", async () => {
    const converter = new AvataxConverter(
      createCache({ [getAvalaraLocationCacheKey("us", "nc")]: warehouse }),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1)],
      [],
      context(),
      DocumentType.SalesOrder
    );

    expect(model.reportingLocationCode).toBe("WH-NC");
    expect(model.addresses.shipFrom).toBe(warehouse.address);
    expect(model.addresses.shipTo).toEqual(
      expect.objectContaining({ city: "Durham", country: "US" })
    );
    expect(model.addresses.singleLocation).toBeUndefined();
  });

  it("falls back to a country-level stock location", async () => {
    const converter = new AvataxConverter(
      createCache({ [getAvalaraLocationCacheKey("us")]: warehouse }),
      createLogger(),
      baseOptions()
    );

    const model = await converter.toTransactionModel(
      [itemLine("item_1", "prod_1", 10, 1)],
      [],
      context(),
      DocumentType.SalesOrder
    );

    expect(model.reportingLocationCode).toBe("WH-NC");
  });
});

describe("AvataxConverter.toAvataxAddress", () => {
  const converter = new AvataxConverter(
    createCache(),
    createLogger(),
    baseOptions()
  );

  it("maps a Medusa address and uppercases the country", () => {
    expect(converter.toAvataxAddress(usAddress as any)).toEqual({
      line1: "512 S Mangum St",
      line2: "Ste 100",
      city: "Durham",
      region: "nc",
      country: "US",
      postalCode: "27701",
    });
  });

  it("uses province for stock location addresses", () => {
    expect(
      converter.toAvataxAddress({
        address_1: "1 Rd",
        city: "Toronto",
        province: "ON",
        country_code: "ca",
        postal_code: "M5V 1J1",
      } as any)
    ).toEqual(expect.objectContaining({ region: "ON", country: "CA" }));
  });

  it("fills missing fields with safe defaults", () => {
    expect(converter.toAvataxAddress({} as any)).toEqual({
      line1: "",
      line2: undefined,
      city: "",
      region: undefined,
      country: "",
      postalCode: "",
    });
  });
});

describe("AvataxConverter.toMedusaTaxLines", () => {
  const converter = new AvataxConverter(
    createCache(),
    createLogger(),
    baseOptions()
  );

  it("derives the rate from taxCalculated / taxableAmount", () => {
    const lines = converter.toMedusaTaxLines(
      {
        lines: [
          {
            lineNumber: "item_1",
            itemCode: "prod_1",
            taxCode: "PC040600",
            taxCalculated: 0.76,
            taxableAmount: 10,
          },
          {
            lineNumber: "ship_1",
            itemCode: "so_ship_1",
            taxCode: "FR020100",
            taxCalculated: 0.5,
            taxableAmount: 5,
          },
        ],
      } as any,
      [itemLine("item_1", "prod_1", 10, 1)],
      [shippingLine("ship_1", 5)]
    );

    expect(lines).toEqual([
      {
        rate: expect.closeTo(7.6, 10),
        name: "PC040600",
        code: "PC040600",
        provider_id: "avalara",
        line_item_id: "item_1",
      },
      {
        rate: 10,
        name: "FR020100",
        code: "FR020100",
        provider_id: "avalara",
        shipping_line_id: "ship_1",
      },
    ]);
  });

  it("returns a zero rate for non-taxable lines", () => {
    const [line] = converter.toMedusaTaxLines(
      {
        lines: [
          {
            lineNumber: "item_1",
            itemCode: "prod_1",
            taxCode: "PC040100",
            taxCalculated: 0,
            taxableAmount: 0,
          },
        ],
      } as any,
      [itemLine("item_1", "prod_1", 10, 1)],
      []
    );

    expect(line.rate).toBe(0);
  });

  it("maps each AvaTax line to its own cart line when two variants share a product", () => {
    const lines = converter.toMedusaTaxLines(
      {
        lines: [
          {
            lineNumber: "item_small",
            itemCode: "prod_1",
            taxCode: "PC040100",
            taxCalculated: 1,
            taxableAmount: 10,
          },
          {
            lineNumber: "item_large",
            itemCode: "prod_1",
            taxCode: "PC040100",
            taxCalculated: 2,
            taxableAmount: 10,
          },
        ],
      } as any,
      [
        itemLine("item_small", "prod_1", 10, 1),
        itemLine("item_large", "prod_1", 10, 1),
      ],
      []
    );

    expect(lines.map((l: any) => [l.line_item_id, l.rate])).toEqual([
      ["item_small", 10],
      ["item_large", 20],
    ]);
  });

  it("throws when AvaTax returns no lines", () => {
    expect(() => converter.toMedusaTaxLines({} as any, [], [])).toThrow(
      "No lines returned from AvaTax transaction"
    );
  });

  it("throws when an AvaTax line has no matching cart line", () => {
    expect(() =>
      converter.toMedusaTaxLines(
        {
          lines: [
            {
              lineNumber: "item_x",
              itemCode: "prod_unknown",
              taxCode: "PC040100",
            },
          ],
        } as any,
        [itemLine("item_1", "prod_1", 10, 1)],
        []
      )
    ).toThrow("No matching item line found");
  });
});
