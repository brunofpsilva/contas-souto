import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { RATE_INCREASE_MAX } from "@/lib/domain";
import { resolveOffer, type OfferFigures } from "@/lib/mortgage";
import { loanPlan } from "@/lib/mortgage-forecast";
import { EMPTY_CONDITION, EMPTY_OFFER, offerFigures, validateOffer, type OfferValues } from "@/lib/offer-validation";

// Made-up simulation.
const offer = (fields: Partial<OfferValues>): OfferValues => ({
  ...EMPTY_OFFER,
  bank: "Banco A",
  amount: "180 000",
  term: "35",
  installment: "812,40",
  ...fields,
});

describe("conditions", () => {
  test("a kind, the details, what for and, only when it lowers the rate, by how much", () => {
    const r = validateOffer(
      offer({
        conditions: [
          { kind: "salary", detail: " dos  dois titulares ", required: "loan", rateIncrease: "0,5" },
          { kind: "lifeInsurance", detail: "", required: "rate", rateIncrease: "0,25" },
          { kind: "", detail: "Subscrever um PPR", required: "rate", rateIncrease: "" },
          { ...EMPTY_CONDITION },
        ],
      }),
      pt,
    );
    expect(r.ok && r.offer.conditions).toEqual([
      // Required: no points (it isn't about the rate).
      { kind: "salary", detail: "dos dois titulares", required: true, rateIncrease: null },
      { kind: "lifeInsurance", detail: "", required: false, rateIncrease: 0.25 },
      // A detail without a kind is "other".
      { kind: "other", detail: "Subscrever um PPR", required: false, rateIncrease: null },
    ]);
  });

  test.each([
    [{ kind: "other", detail: " ", required: "rate", rateIncrease: "0,2" }, pt.validation.conditionDetailRequired],
    [{ kind: "card", detail: "", required: "rate", rateIncrease: "abc" }, pt.validation.rateIncreaseInvalid(RATE_INCREASE_MAX)],
    [{ kind: "card", detail: "", required: "rate", rateIncrease: "0" }, pt.validation.rateIncreaseInvalid(RATE_INCREASE_MAX)],
    [{ kind: "card", detail: "", required: "rate", rateIncrease: "6" }, pt.validation.rateIncreaseInvalid(RATE_INCREASE_MAX)],
    [{ kind: "card", detail: "x".repeat(121), required: "rate", rateIncrease: "" }, pt.validation.conditionTooLong(120)],
  ])("%o -> error", (condition, message) => {
    const r = validateOffer(offer({ conditions: [condition] }), pt);
    expect(!r.ok && r.errors["condition.0"]).toBe(message);
  });
});

describe("perks", () => {
  test("a sentence and, for money at the deed, its amount", () => {
    const r = validateOffer(
      offer({
        perks: [
          { text: " Cashback  de 1 % ", atDeed: "1 800" },
          { text: "Cartão sem anuidade no 1.º ano", atDeed: "" },
          { text: "", atDeed: "" },
        ],
      }),
      pt,
    );
    expect(r.ok && r.offer.perks).toEqual([
      { text: "Cashback de 1 %", atDeed: 1800 },
      { text: "Cartão sem anuidade no 1.º ano", atDeed: null },
    ]);
  });

  test.each([
    [{ text: "", atDeed: "100" }, pt.validation.perkTextRequired],
    [{ text: "Cashback", atDeed: "abc" }, pt.validation.amountNotNumber],
    [{ text: "Cashback", atDeed: "-5" }, pt.validation.amountNegative],
    [{ text: "x".repeat(121), atDeed: "" }, pt.validation.perkTooLong(120)],
  ])("%o -> error", (perk, message) => {
    const r = validateOffer(offer({ perks: [perk] }), pt);
    expect(!r.ok && r.errors["perk.0"]).toBe(message);
  });

  test("while typing, only perks with a sentence and an amount count", () => {
    const f = offerFigures(offer({ perks: [{ text: "Cashback", atDeed: "500" }, { text: "", atDeed: "200" }, { text: "Oferta", atDeed: "" }] }));
    expect(f?.perks).toEqual([{ text: "Cashback", atDeed: 500 }]);
  });
});

describe("commissions on paying early", () => {
  test("kept only for the stretches of the rate there are", () => {
    const fields = { earlyRepaymentFixed: "1,5", earlyRepaymentVariable: "0,5" };
    expect(validateOffer(offer({ ...fields }), pt)).toMatchObject({ ok: true, offer: { earlyRepaymentFixed: null, earlyRepaymentVariable: 0.5 } });
    expect(validateOffer(offer({ ...fields, rateType: "fixed", fixedRate: "3" }), pt)).toMatchObject({
      ok: true,
      offer: { earlyRepaymentFixed: 1.5, earlyRepaymentVariable: null },
    });
    expect(validateOffer(offer({ ...fields, rateType: "mixed", fixedYears: "3", fixedRate: "3" }), pt)).toMatchObject({
      ok: true,
      offer: { earlyRepaymentFixed: 1.5, earlyRepaymentVariable: 0.5 },
    });
  });
});

describe("the perks in the forecast", () => {
  const o: OfferFigures = {
    amount: 200_000,
    termMonths: 480,
    rateType: "fixed",
    indexValue: null,
    spread: null,
    fixedRate: 3,
    fixedYears: null,
    tan: 3,
    taeg: null,
    installment: 700,
    installmentAfter: null,
    insuranceMonthly: null,
    otherMonthly: null,
    mtic: null,
    upfrontCosts: [{ name: "Avaliação", amount: 300 }],
    perks: [],
    earlyRepaymentFixed: null,
    earlyRepaymentVariable: null,
  };
  const house = { housePrice: 250_000, depositPaid: 25_000, youngBuyerShare: 1 };
  const atDeed = (perks: OfferFigures["perks"]) =>
    loanPlan({ ...o, perks }, resolveOffer({ ...o, perks }, null), house, "2027-01-15", "2026-10", 36).atDeed.map((p) => [p.key, p.amount]);

  test("come off the costs first, then the rest of the price", () => {
    // Costs: 300 + 1 200 of stamp duty on the loan; rest of the price: 25 000.
    expect(atDeed([])).toEqual([
      ["rest", 25_000],
      ["costs", 1500],
    ]);
    expect(atDeed([{ text: "Cashback", atDeed: 1000 }])).toEqual([
      ["rest", 25_000],
      ["costs", 500],
    ]);
    expect(atDeed([{ text: "Cashback", atDeed: 2000 }])).toEqual([["rest", 24_500]]);
  });
});
