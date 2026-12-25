import {
  DeliveryDiscountSelectionStrategy,
  DeliveryMethod,
  DiscountClass,
} from "../generated/api";
import {
  discountMessage,
  findMatchingZone,
  parseConfiguration,
  vatIncludedAmount,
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
  if (!configuration.pricesIncludeVat || !configuration.adjustShipping) {
    return { operations: [] };
  }

  const candidates = [];
  for (const group of input.cart.deliveryGroups) {
    const zone = findMatchingZone(configuration, group.deliveryAddress);
    if (!zone) continue;

    for (const option of group.deliveryOptions) {
      if (option.deliveryMethodType !== DeliveryMethod.Shipping) continue;

      const discountAmount = vatIncludedAmount(
        option.cost.amount,
        configuration.defaultVatRate,
      );
      if (discountAmount <= 0) continue;

      candidates.push({
        message: discountMessage(zone.name),
        targets: [{ deliveryOption: { handle: option.handle } }],
        value: {
          fixedAmount: {
            amount: discountAmount.toFixed(2),
          },
        },
      });
    }
  }

  if (!candidates.length) {
    return { operations: [] };
  }

  return {
    operations: [
      {
        deliveryDiscountsAdd: {
          candidates,
          selectionStrategy: DeliveryDiscountSelectionStrategy.All,
        },
      },
    ],
  };
}
