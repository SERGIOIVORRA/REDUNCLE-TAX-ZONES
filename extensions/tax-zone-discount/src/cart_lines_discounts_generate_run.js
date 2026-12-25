import {
  DiscountClass,
  ProductDiscountSelectionStrategy,
} from "../generated/api";
import {
  discountMessage,
  findMatchingZone,
  isLineExcluded,
  parseConfiguration,
  readDeliveryAddress,
  readLineVatRate,
  vatIncludedAmount,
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
  if (!configuration.pricesIncludeVat) {
    return { operations: [] };
  }

  const zone = findMatchingZone(
    configuration,
    readDeliveryAddress(input.cart),
  );
  if (!zone) {
    return { operations: [] };
  }

  const candidates = [];
  for (const line of input.cart.lines) {
    if (isLineExcluded(line)) continue;

    const discountAmount = vatIncludedAmount(
      line.cost.subtotalAmount.amount,
      readLineVatRate(line, configuration.defaultVatRate),
    );
    if (discountAmount <= 0) continue;

    candidates.push({
      message: discountMessage(zone.name),
      targets: [{ cartLine: { id: line.id } }],
      value: {
        fixedAmount: {
          amount: discountAmount.toFixed(2),
          appliesToEachItem: false,
        },
      },
    });
  }

  if (!candidates.length) {
    return { operations: [] };
  }

  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates,
          selectionStrategy: ProductDiscountSelectionStrategy.All,
        },
      },
    ],
  };
}
