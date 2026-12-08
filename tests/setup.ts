import "@testing-library/jest-dom/vitest";
import os from "node:os";
import path from "node:path";

process.env.TRIPSPHERE_DATA_FILE = path.join(
  os.tmpdir(),
  `tripsphere-vitest-${process.pid}.json`
);
