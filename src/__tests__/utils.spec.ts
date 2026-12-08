import { Modules } from "@medusajs/framework/utils";
import {
  getAvalaraCustomerCacheKey,
  getAvalaraLocationCacheKey,
  getAvalaraProductCacheKey,
  getAvalaraTaxIncludedCacheKey,
  hasAddressChanged,
  isValidEntityUseCode,
  PaginationSchema,
  withAvalaraPlugin,
} from "../utils";
import { baseOptions } from "./helpers";

describe("cache keys", () => {
  it("builds product and customer keys", () => {
    expect(getAvalaraProductCacheKey("prod_1")).toBe("avalara:product:prod_1");
    expect(getAvalaraCustomerCacheKey("cus_1")).toBe("avalara:customer:cus_1");
  });

  it("lowercases country and province in location keys", () => {
    expect(getAvalaraLocationCacheKey("US")).toBe("avalara:location:us");
    expect(getAvalaraLocationCacheKey("US", "NC")).toBe(
      "avalara:location:us:nc"
    );
  });

  it("lowercases the country in the tax-included key", () => {
    expect(getAvalaraTaxIncludedCacheKey("DE")).toBe(
      "avalara:country:de:tax_included"
    );
  });
});

describe("isValidEntityUseCode", () => {
  it.each(["A", "G", "R", "Taxable"])("accepts %s", (code) => {
    expect(isValidEntityUseCode(code)).toBe(true);
  });

  it.each(["", "O", "a", "taxable", "Z"])("rejects %p", (code) => {
    expect(isValidEntityUseCode(code)).toBe(false);
  });
});

describe("hasAddressChanged", () => {
  const address = {
    line1: "1 Main St",
    line2: undefined,
    city: "Durham",
    region: "NC",
    country: "US",
    postalCode: "27701",
  };

  it("returns false for identical addresses", () => {
    expect(hasAddressChanged(address, { ...address })).toBe(false);
  });

  it.each(["line1", "line2", "city", "region", "country", "postalCode"])(
    "detects a change in %s",
    (field) => {
      expect(hasAddressChanged(address, { ...address, [field]: "X" })).toBe(
        true
      );
    }
  );
});

describe("PaginationSchema", () => {
  it("parses query-string numbers", () => {
    expect(PaginationSchema.parse({ offset: "20", limit: "5" })).toEqual({
      offset: 20,
      limit: 5,
    });
  });

  it("applies defaults", () => {
    expect(PaginationSchema.parse({})).toEqual({ offset: 0, limit: 10 });
  });
});

describe("withAvalaraPlugin", () => {
  it("registers the plugin and its modules while keeping existing config", () => {
    const existingModule = { resolve: "./src/modules/custom" };
    const options = baseOptions();
    const config = withAvalaraPlugin(
      {
        projectConfig: { databaseUrl: "postgres://localhost/db" } as any,
        plugins: ["other-plugin"],
        modules: [existingModule],
      },
      options
    );

    expect(config.projectConfig).toEqual({
      databaseUrl: "postgres://localhost/db",
    });
    expect(config.plugins).toEqual(["other-plugin", "@u11d/medusa-avalara"]);
    expect(config.modules[0]).toBe(existingModule);

    const resolves = config.modules.map((m: any) => m.resolve);
    expect(resolves).toEqual([
      "./src/modules/custom",
      "@u11d/medusa-avalara/modules/avalara-product",
      "@u11d/medusa-avalara/modules/avalara-customer",
      "@u11d/medusa-avalara/modules/avatax-factory",
      "@medusajs/medusa/tax",
    ]);

    const taxModule = config.modules[4] as any;
    expect(taxModule.options.providers).toEqual([
      { resolve: "@u11d/medusa-avalara/providers/avatax", options },
    ]);
    expect(taxModule.dependencies).toEqual([Modules.CACHE]);
  });

  it("works when the config has no plugins or modules", () => {
    const config = withAvalaraPlugin({} as any, baseOptions());
    expect(config.plugins).toEqual(["@u11d/medusa-avalara"]);
    expect(config.modules).toHaveLength(4);
  });

  it("throws when modules is given as an object", () => {
    expect(() =>
      withAvalaraPlugin({ modules: {} } as any, baseOptions())
    ).toThrow("Modules in the config must be an array");
  });
});
