import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatCompactUptime,
  formatDiskGB,
  formatRate,
  formatUptime,
} from "./format";

describe("formatBytes", () => {
  it("handles zero, negative, sub-byte, and invalid numbers safely", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-50)).toBe("0 B");
    expect(formatBytes(0.001)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });

  it("formats binary units accurately", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(1024 * 1024 * 12.5)).toBe("12.5 MiB");
    expect(formatBytes(1024 ** 3 * 2)).toBe("2.0 GiB");
  });
});

describe("formatRate", () => {
  it("prevents negative log index on tiny rates", () => {
    expect(formatRate(0)).toBe("0 B/s");
    expect(formatRate(0.001)).toBe("0 B/s");
    expect(formatRate(-1)).toBe("0 B/s");
    expect(formatRate(500)).toBe("500 B/s");
    expect(formatRate(2048)).toBe("2.0 KB/s");
  });
});

describe("formatDiskGB", () => {
  it("formats GB and TB cleanly", () => {
    expect(formatDiskGB(0)).toBe("0 GB");
    expect(formatDiskGB(58_900_000_000)).toBe("58.9 GB");
    expect(formatDiskGB(456_000_000_000)).toBe("456 GB");
    expect(formatDiskGB(2_500_000_000_000)).toBe("2.50 TB");
  });
});

describe("uptime formatters", () => {
  it("uses English compact and full units", () => {
    expect(formatCompactUptime(90061)).toBe("1d1h");
    expect(formatCompactUptime(3660)).toBe("1h1m");
    expect(formatCompactUptime(120)).toBe("2m");
    expect(formatUptime(90061)).toBe("1d 1h 1m");
  });
});
