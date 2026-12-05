// The Claude connector's MCP server: two tools, to list the simulations and to add one read from a
// document. Nothing chooses, edits or deletes: that is always done in the app (docs/credito-habitacao.md, section 8).
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { messagesFor } from "@/i18n/config";
import { cleanSources, offerChecks, offerInputSchema, toOfferValues } from "./connector";
import { getSettings, listBanks, listOffers } from "./data";
import { getEuriborHistory, simulationEuribor } from "./euribor-store";
import { offerEuribor, perMonth, resolveOffer, sortOffers } from "./mortgage";
import { validateOffer } from "./offer-validation";
import { knownSpelling } from "./validation";

/** The answer of a tool: the data as JSON, as text and as structured content. */
function answer(data: Record<string, unknown>, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, ...(isError && { isError }) };
}

const INSTRUCTIONS =
  "Contas Souto is a couple's app for the money of their new house. These tools let you list the mortgage simulations " +
  "saved in it and add one you read from a document the user shares (a FINE, a bank's simulation, a screenshot). " +
  "A simulation you add stays to review («Por rever» in the app) until one of them confirms it there; you can't choose, edit or delete one. " +
  "Before adding, list the simulations to avoid adding the same one twice.";

/** The connector's server; `appUrl` is the app's address, for the links to each simulation. */
export function connectorServer(appUrl: string): McpServer {
  const server = new McpServer({ name: "contas-souto", title: "Contas Souto", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const link = (id: number) => `${appUrl}/mortgage/${id}`;

  server.registerTool(
    "list_mortgage_simulations",
    {
      title: "List mortgage simulations",
      description:
        "Lists the mortgage simulations saved in Contas Souto, those to review first and then the cheapest per month, with their status and main figures; " +
        "and the house purchase (price, deposit already paid, the part with IMT Jovem). Figures the app worked out are marked in `calculated`.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const [offers, history, settings] = await Promise.all([listOffers(), getEuriborHistory(), getSettings()]);
      const rows = offers.map((o) => {
        const r = resolveOffer(o, offerEuribor(o, history));
        return { o, r, perMonth: perMonth(r.installment.value, o) };
      });
      const sorted = sortOffers(rows.map((x) => ({ ...x, status: x.o.status, bank: x.o.bank })));
      return answer({
        house: { price: settings.housePrice, depositPaid: settings.depositPaid, imtJovemShare: settings.youngBuyerShare },
        simulations: sorted.map(({ o, r, perMonth }) => ({
          id: o.id,
          bank: o.bank,
          status: o.status,
          source: o.source,
          simulatedOn: o.receivedOn,
          validUntil: o.validUntil,
          amount: o.amount,
          termMonths: o.termMonths,
          rateType: o.rateType,
          rateIndex: o.rateIndex,
          fixedYears: o.fixedYears,
          tan: r.tan.value,
          spread: r.spread.value,
          installment: r.installment.value,
          installmentAfter: r.installmentAfter.value,
          perMonth,
          taeg: r.taeg.value,
          mtic: r.mtic.value,
          calculated: offerChecks(r).calculated.map((c) => c.field),
          link: link(o.id),
        })),
      });
    },
  );

  server.registerTool(
    "add_mortgage_simulation",
    {
      title: "Add a mortgage simulation",
      description:
        "Saves a mortgage simulation read from a document (a FINE, a bank's simulation, a screenshot) for the couple to review in Contas Souto. " +
        "Send only what the document says, with each field's source sentence: what is left out, the app works out (the Euribor from the ECB, the TAN, " +
        "the installment, the TAEG, the MTIC and the stamp duty on the loan). The simulation is saved to review («Por rever» in the app) and counts only after it is confirmed there. " +
        "Returns the link to review it, the figures where the app's maths differs from the bank's, and what the app worked out. " +
        "Tell the user about the differences and give them the link.",
      inputSchema: offerInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (input) => {
      const t = messagesFor("pt");
      const values = toOfferValues(input);
      const { receivedOn, euribor } = await simulationEuribor(values);
      const r = validateOffer(values, t, euribor);
      if (!r.ok) return answer({ saved: false, errors: r.errors }, true);
      r.offer.bank = knownSpelling(r.offer.bank, await listBanks());

      const [saved] = await db
        .insert(schema.mortgageOffers)
        .values({ ...r.offer, receivedOn, referenceEuribor: euribor, status: "review", source: "claude", sources: cleanSources(input.sources) })
        .returning({ id: schema.mortgageOffers.id });
      revalidatePath("/", "layout");
      const { differs, calculated } = offerChecks(resolveOffer(r.offer, euribor));
      return answer({ saved: true, id: saved.id, status: "review", link: link(saved.id), differs, calculated, ecbEuribor: euribor });
    },
  );

  return server;
}
