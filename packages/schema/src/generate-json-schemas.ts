import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zodToJsonSchema } from "zod-to-json-schema";
import {
  AssetManifestSchema,
  CatalogIndexSchema,
  CatalogItemSchema,
  GateReportSchema,
  ImageProviderConfigSchema,
  MotionManifestSchema,
  ProjectSpecSchema,
  ShotSpecBaseSchema,
  StyleManifestSchema,
  TimelineSchema,
  TtsProviderConfigSchema,
} from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "..", "schemas");
fs.mkdirSync(outDir, { recursive: true });

const SCHEMAS: Array<{ file: string; name: string; schema: Parameters<typeof zodToJsonSchema>[0] }> = [
  { file: "shot-spec.schema.json", name: "ShotSpec", schema: ShotSpecBaseSchema },
  { file: "project-spec.schema.json", name: "ProjectSpec", schema: ProjectSpecSchema },
  { file: "timeline.schema.json", name: "Timeline", schema: TimelineSchema },
  { file: "gate-report.schema.json", name: "GateReport", schema: GateReportSchema },
  { file: "catalog-item.schema.json", name: "CatalogItem", schema: CatalogItemSchema },
  { file: "catalog-index.schema.json", name: "CatalogIndex", schema: CatalogIndexSchema },
  { file: "style-manifest.schema.json", name: "StyleManifest", schema: StyleManifestSchema },
  { file: "motion-manifest.schema.json", name: "MotionManifest", schema: MotionManifestSchema },
  { file: "asset-manifest.schema.json", name: "AssetManifest", schema: AssetManifestSchema },
  { file: "tts-provider.schema.json", name: "TtsProviderConfig", schema: TtsProviderConfigSchema },
  { file: "image-provider.schema.json", name: "ImageProviderConfig", schema: ImageProviderConfigSchema },
];

for (const { file, name, schema } of SCHEMAS) {
  const jsonSchema = zodToJsonSchema(schema, {
    name,
    target: "jsonSchema7",
    $refStrategy: "none",
  });
  const targetPath = path.join(outDir, file);
  fs.writeFileSync(targetPath, `${JSON.stringify(jsonSchema, null, 2)}\n`, "utf8");
}

console.log(`Generated ${SCHEMAS.length} JSON Schema files in ${outDir}`);
