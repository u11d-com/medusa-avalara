import { AvataxOptionsValidator } from "../services/avatax-options-validator";
import { baseOptions } from "./helpers";

describe("AvataxOptionsValidator", () => {
  it("accepts a complete set of options", () => {
    expect(AvataxOptionsValidator.validateOptions(baseOptions())).toBe(true);
  });

  it("rejects missing options object", () => {
    expect(() =>
      AvataxOptionsValidator.validateOptions(undefined as any)
    ).toThrow("must be provided as an object");
  });

  it.each(["accountId", "licenseKey", "companyId", "companyCode", "environment"])(
    "requires %s",
    (field) => {
      const options: Record<string, unknown> = { ...baseOptions() };
      delete options[field];
      expect(() => AvataxOptionsValidator.validateOptions(options)).toThrow(
        `AvaTax ${field} is required`
      );
    }
  );

  it("rejects accountId passed as a string (e.g. raw env var)", () => {
    expect(() =>
      AvataxOptionsValidator.validateOptions({
        ...baseOptions(),
        accountId: "123",
      })
    ).toThrow("AvaTax accountId must be a number");
  });

  it("rejects an empty licenseKey", () => {
    expect(() =>
      AvataxOptionsValidator.validateOptions({
        ...baseOptions(),
        licenseKey: "  ",
      })
    ).toThrow("must be a non-empty string");
  });

  it("rejects an unknown environment", () => {
    expect(() =>
      AvataxOptionsValidator.validateOptions({
        ...baseOptions(),
        environment: "staging",
      })
    ).toThrow("Must be one of: sandbox, production");
  });

  it.each(["machineName", "defaultTaxCode", "shippingTaxCode"])(
    "treats an undefined %s (unset env var) as not provided",
    (field) => {
      expect(
        AvataxOptionsValidator.validateOptions({
          ...baseOptions(),
          [field]: undefined,
        })
      ).toBe(true);
    }
  );

  it.each(["machineName", "defaultTaxCode", "shippingTaxCode"])(
    "rejects empty optional %s",
    (field) => {
      expect(() =>
        AvataxOptionsValidator.validateOptions({
          ...baseOptions(),
          [field]: "",
        })
      ).toThrow(`AvaTax ${field} must be a non-empty string if provided`);
    }
  );
});
