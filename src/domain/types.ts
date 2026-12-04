import { z } from "zod";

export interface RequestItem {
  readonly id: string;
  readonly description: string;
  readonly quantity: number;
  /** The unit the company counts in: "resma", "un", "kg". */
  readonly unit: string;
}

export interface PurchaseRequest {
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly requester: string;
  /** YYYY-MM-DD */
  readonly neededBy: string;
  readonly items: readonly RequestItem[];
}

export type Channel = "email" | "whatsapp" | "pdf";

/** A quote as it arrived: the text of an email, a WhatsApp export or a PDF. */
export interface QuoteSource {
  readonly id: string;
  /** How the person refers to it before anything is extracted. */
  readonly label: string;
  readonly channel: Channel;
  /** YYYY-MM-DD */
  readonly receivedAt: string;
  readonly text: string;
}

const evidence = z
  .string()
  .describe(
    "The exact words from the quote that state this value, copied character for character. Empty string if the quote does not state it.",
  );

export const ExtractedLineSchema = z.object({
  requestItemId: z
    .string()
    .nullable()
    .describe("The id of the requested item this line offers, or null if it matches none of them."),
  description: z.string().describe("The product as the supplier described it."),
  quantity: z
    .number()
    .nullable()
    .describe("How many of the quoted unit the supplier offers. Null if the quote does not say."),
  unit: z.string().describe("The unit as the supplier wrote it: cx, resma, un, kg."),
  unitsPerPack: z
    .number()
    .describe(
      "How many of the requested item's unit one quoted unit contains. 10 for a box of 10 reams when the request counts reams; 1 when the units match.",
    ),
  unitPrice: z.number().describe("Price in BRL for one quoted unit, as a number: 289.9 for R$ 289,90."),
  evidence,
});

export const QuoteExtractionSchema = z.object({
  supplierName: z.string(),
  cnpj: z.string().nullable().describe("The CNPJ exactly as written, punctuation included. Null if absent."),
  cnpjEvidence: evidence,
  lines: z.array(ExtractedLineSchema),
  freight: z.object({
    amount: z.number().nullable().describe("Freight in BRL. 0 if free, null if not stated."),
    freeAbove: z.number().nullable().describe("Order value in BRL above which freight is free, if the quote says so."),
    evidence,
  }),
  payment: z.object({
    summary: z.string().describe("The payment terms in a few words, in Portuguese."),
    days: z.number().nullable().describe("Days until the (first) payment is due. 0 for payment on order."),
    cashDiscountPct: z.number().nullable().describe("Discount in percent for paying upfront, if offered."),
    evidence,
  }),
  delivery: z.object({
    days: z.number().nullable(),
    businessDays: z.boolean().nullable().describe("true for business days, false for calendar days, null if the quote does not say."),
    evidence,
  }),
  validUntil: z.object({
    date: z.string().nullable().describe("YYYY-MM-DD. Work it out from the quote date when the quote gives a number of days."),
    evidence,
  }),
  uncertainties: z
    .array(z.string())
    .describe("Anything a buyer should confirm before ordering, in Portuguese, one short sentence each."),
});

export type ExtractedLine = z.infer<typeof ExtractedLineSchema>;
export type QuoteExtraction = z.infer<typeof QuoteExtractionSchema>;
