export const extractionSchema = {
  type: "object",
  properties: {
    printed_total: {
      type: "string",
      description: "The total for current bill charges as a string exactly as printed. Return the amount that the charge rows add up to, not an after-due-date amount.",
    },
    lines: {
      type: "array",
      description: "List current bill charge rows only. Include subsidies, rebates, arrears, and rounding rows with their printed sign. Do not include subtotal or total rows. Put all percentage surcharges and duties in taxes.",
      items: {
        type: "object",
        properties: {
          label: { type: "string", description: "The row label exactly as printed." },
          amount: { type: "string", description: "The amount exactly as printed, preserving a minus sign, brackets, or CR sign." },
          quantity: { type: "string", description: "The quantity exactly as printed. Leave empty when no quantity is printed." },
          rate: { type: "string", description: "The per-unit rupee rate exactly as printed. Leave empty when no rate is printed." },
        },
      },
    },
    taxes: {
      type: "array",
      description: "List current bill percentage surcharges and duties only. Keep each amount's printed sign. Do not repeat subtotal or total rows.",
      items: {
        type: "object",
        properties: {
          label: { type: "string", description: "The tax or duty label exactly as printed." },
          amount: { type: "string", description: "The amount exactly as printed, preserving a minus sign, brackets, or CR sign." },
          percent: { type: "string", description: "The percentage exactly as printed. Leave empty when no percentage is printed." },
          base: { type: "string", description: "The base amount exactly as printed. Fill this only when a base amount is printed; otherwise leave empty. Never calculate or infer a base." },
        },
      },
    },
  },
} as const;

export const extractionSchemaJson = JSON.stringify(extractionSchema);
