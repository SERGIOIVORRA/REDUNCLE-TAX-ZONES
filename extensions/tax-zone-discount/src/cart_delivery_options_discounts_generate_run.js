import {
  DeliveryDiscountSelectionStrategy,
  DiscountClass,
} from "../generated/api";
import {
  calculateShippingDiscounts,
  parseConfiguration,
} from "./tax-zone.js";

/**
 * @typedef {import("../generated/api").DeliveryInput} RunInput
 * @typedef {import("../generated/api").CartDeliveryOptionsDiscountsGenerateRunResult} CartDeliveryOptionsDiscountsGenerateRunResult
 */

/**
 * @param {RunInput} input
 * @returns {CartDeliveryOptionsDiscountsGenerateRunResult}
 */
export function cartDeliveryOptionsDiscountsGenerateRun(input) {
  const hasShippingDiscountClass = input.discount.discountClasses.includes(
    DiscountClass.Shipping,
  );
  if (!hasShippingDiscountClass) {
    return { operations: [] };
  }

  const configuration = parseConfiguration(
    input.discount.metafield?.jsonValue,
  );
  const discounts = calculateShippingDiscounts(configuration, input.cart).filter(
    (discount) => discount.handle,
  );
  if (!discounts.length) {
    return { operations: [] };
  }

  return {
    operations: [
      {
        deliveryDiscountsAdd: {
          candidates: discounts.map((discount) => ({
            message: discount.message,
            targets: [{ deliveryOption: { handle: discount.handle } }],
            value: {
              fixedAmount: {
                amount: discount.amount.toFixed(2),
              },
            },
          })),
          selectionStrategy: DeliveryDiscountSelectionStrategy.All,
        },
      },
    ],
  };
}
