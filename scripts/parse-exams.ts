import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { buildExamDatasetFromWorkbook } from "../server/src/services/examParser.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_EXCEL_PATH = "/Users/ns/Downloads/Scheduling Plan - Students(Dec'26).xlsx";
const OUTPUT_JSON_PATH = path.resolve(REPO_ROOT, "client/src/data/exams.json");

async function main() {
  const inputPath = path.resolve(process.argv[2] ?? DEFAULT_EXCEL_PATH);
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Excel file not found: ${inputPath}`);
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(inputPath);

  const dataset = buildExamDatasetFromWorkbook(wb, path.basename(inputPath), {
    generatedAt: new Date().toISOString(),
  });
  const serialized = JSON.stringify(dataset, null, 2);

  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) {
    throw new Error("Privacy check failed: email address detected in serialized exam dataset.");
  }

  fs.mkdirSync(path.dirname(OUTPUT_JSON_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON_PATH, `${serialized}\n`, "utf8");

  console.log(`Parsed ${path.basename(inputPath)} -> ${path.relative(REPO_ROOT, OUTPUT_JSON_PATH)}`);
  console.log(`Total students: ${dataset.stats.students}, exam entries: ${dataset.stats.exams}, subjects: ${dataset.stats.subjects}`);
  console.log(`Date range: ${dataset.stats.dateRange.start} to ${dataset.stats.dateRange.end}`);
  for (const b of dataset.batches) {
    const withRoll = dataset.students.filter((s) => s.batch === b.batch && Boolean(s.rollNumber)).length;
    console.log(
      `  ${b.batch} (${b.semester}): ${b.studentCount} students (${withRoll} with roll no.), ${b.examCount} exam entries, ${b.dateRange.start}..${b.dateRange.end}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
