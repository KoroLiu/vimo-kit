import { GateReportSchema, type GateDefect, type GateReport } from "@vimo-kit/schema";

export type GateReportInput = Omit<GateReport, "textSummary">;

function formatDefectLine(defect: GateDefect, index: number): string {
  const locParts: string[] = [];
  if (defect.frame !== undefined) locParts.push(`frame ${defect.frame}`);
  if (defect.timeSec !== undefined) locParts.push(`${defect.timeSec.toFixed(2)}s`);
  if (defect.gridCell) locParts.push(`cell ${defect.gridCell}`);
  if (defect.box) locParts.push(`box [${defect.box.join(",")}]`);
  const loc = locParts.length > 0 ? ` (${locParts.join(", ")})` : "";
  const quote = defect.textQuote ? ` quote="${defect.textQuote}"` : "";
  const lines = [
    `${index + 1}. [${defect.severity.toUpperCase()}][${defect.code}]${loc}${quote}: ${defect.message}`,
  ];
  if (defect.suggestedFix) {
    lines.push(`   Suggested fix: ${defect.suggestedFix}`);
  }
  return lines.join("\n");
}

/**
 * Format a crisp, self-contained plain-text Gate summary so non-vision coding agents
 * (e.g. DeepSeek) can diagnose and repair layout/runtime/security defects without viewing PNGs.
 */
export function formatGateTextSummary(report: GateReportInput): string {
  const fatalCount = report.defects.filter((d) => d.severity === "fatal").length;
  const errorCount = report.defects.filter((d) => d.severity === "error").length;
  const warningCount = report.defects.filter((d) => d.severity === "warning").length;

  const lines: string[] = [
    `GATE RESULT: ${report.pass ? "PASS" : "FAIL"} | shot=${report.shotId ?? "unnamed"} | aspect=${report.aspect} | frames=${report.framePaths.length} | defects=${report.defects.length} (fatal=${fatalCount}, error=${errorCount}, warning=${warningCount})`,
  ];

  if (report.momentsSec.length > 0) {
    const shown = report.momentsSec.slice(0, 12).map((s) => `${s}s`).join(", ");
    const suffix = report.momentsSec.length > 12 ? `, ... (${report.momentsSec.length} total)` : "";
    lines.push(`Sampled moments: ${shown}${suffix}`);
  }

  if (report.contactSheetPath) {
    lines.push(`Contact sheet (6x6): ${report.contactSheetPath}`);
  }

  if (report.problems.length > 0) {
    lines.push("Blocking problems:");
    report.problems.forEach((p, i) => lines.push(`  - [${i + 1}] ${p}`));
  }

  if (report.defects.length > 0) {
    lines.push("Structured defects (grid columns A-F left-to-right, rows 1-6 top-to-bottom):");
    report.defects.forEach((d, i) => lines.push(formatDefectLine(d, i)));
  } else if (report.pass && report.problems.length === 0) {
    lines.push("No layout, security, or rendering defects detected. Shot is ready to render.");
  }

  if (report.measureError) {
    lines.push(`Measurement note: ${report.measureError}`);
  }

  return lines.join("\n");
}

/**
 * Build and Zod-validate a `GateReport` matching `@vimo-kit/schema` (`GateReportSchema`).
 */
export function buildGateReport(input: GateReportInput): GateReport {
  const textSummary = formatGateTextSummary(input);
  return GateReportSchema.parse({
    ...input,
    textSummary,
  });
}
