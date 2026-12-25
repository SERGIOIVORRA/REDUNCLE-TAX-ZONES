import {
  DiscountClass,
  ProductDiscountSelectionStrategy,
} from "../generated/api";
import {
  calculateProductDiscounts,
  parseConfiguration,
} from "./tax-zone.js";

/**
 * @typedef {import("../generated/api").CartInput} RunInput
 * @typedef {import("../generated/api").CartLinesDiscountsGenerateRunResult} CartLinesDiscountsGenerateRunResult
 */

/**
 * @param {RunInput} input
 * @returns {CartLinesDiscountsGenerateRunResult}
 */
export function cartLinesDiscountsGenerateRun(input) {
  const hasProductDiscountClass = input.discount.discountClasses.includes(
    DiscountClass.Product,
  );
  if (!hasProductDiscountClass || !input.cart.lines.length) {
    return { operations: [] };
  }

  const configuration = parseConfiguration(
    input.discount.metafield?.jsonValue,
  );
  const discounts = calculateProductDiscounts(configuration, input.cart);
  if (!discounts.length) {
    return { operations: [] };
  }

  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates: discounts.map((discount) => ({
            message: discount.message,
            targets: [{ cartLine: { id: discount.id } }],
            value: {
              fixedAmount: {
                amount: discount.amount.toFixed(2),
                appliesToEachItem: false,
              },
            },
          })),
          selectionStrategy: ProductDiscountSelectionStrategy.All,
        },
      },
    ],
  };
}
