import { parseConfiguration, validateTaxZoneAddresses } from "./tax-zone.js";

/**
 * @typedef {import("../generated/api").CartValidationsGenerateRunInput} CartValidationsGenerateRunInput
 * @typedef {import("../generated/api").CartValidationsGenerateRunResult} CartValidationsGenerateRunResult
 */

/**
 * @param {CartValidationsGenerateRunInput} input
 * @returns {CartValidationsGenerateRunResult}
 */
export function cartValidationsGenerateRun(input) {
  const configuration = parseConfiguration(
    input.validation?.metafield?.jsonValue,
  );
  const errors = validateTaxZoneAddresses({
    configuration,
    buyerJourneyStep: input.buyerJourney?.step,
    cart: input.cart,
  });

  return {
    operations: [
      {
        validationAdd: {
          errors,
        },
      },
    ],
  };
}
