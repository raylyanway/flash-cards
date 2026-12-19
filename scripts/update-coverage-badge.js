import { readFile, writeFile } from "node:fs/promises";

const summary = JSON.parse(
  await readFile("coverage/coverage-summary.json", "utf8"),
);
const percentage = Number(summary.total.lines.pct);
if (!Number.isFinite(percentage)) {
  throw new Error("Coverage summary does not contain a valid line percentage.");
}

const value = `${percentage.toFixed(1)}%`;
const color =
  percentage >= 90
    ? "#4c1"
    : percentage >= 75
      ? "#97ca00"
      : percentage >= 60
        ? "#dfb317"
        : "#e05d44";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="166" height="20" role="img" aria-label="Core utility test coverage: ${value}"><title>Core utility test coverage: ${value}</title><linearGradient id="b" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="a"><rect width="166" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#a)"><path fill="#555" d="M0 0h105v20H0z"/><path fill="${color}" d="M105 0h61v20h-61z"/><path fill="url(#b)" d="M0 0h166v20H0z"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="52.5" y="15">core coverage</text><text x="135.5" y="15">${value}</text></g></svg>\n`;

await writeFile("coverage-badge.svg", svg, "utf8");
console.log(`Updated coverage badge: ${value}`);
