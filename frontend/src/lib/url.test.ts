import { describe, expect, it } from "vitest";
import { isPrivateHost, resolveReachableUrl } from "./url";

describe("isPrivateHost", () => {
  it("identifies RFC1918 and loopback addresses", () => {
    expect(isPrivateHost("10.11.36.28")).toBe(true);
    expect(isPrivateHost("192.168.1.10")).toBe(true);
    expect(isPrivateHost("172.16.0.1")).toBe(true);
    expect(isPrivateHost("172.31.255.254")).toBe(true);
    expect(isPrivateHost("localhost")).toBe(true);
    expect(isPrivateHost("127.0.0.1")).toBe(true);
  });

  it("does not flag public IPs or domains", () => {
    expect(isPrivateHost("43.157.243.48")).toBe(false);
    expect(isPrivateHost("172.32.0.1")).toBe(false);
    expect(isPrivateHost("panel.example.com")).toBe(false);
  });
});

describe("resolveReachableUrl", () => {
  it("rewrites private VPC IP to current public host", () => {
    expect(resolveReachableUrl("http://10.11.36.28:3456", "43.157.243.48")).toBe(
      "http://43.157.243.48:3456",
    );
    expect(resolveReachableUrl("http://192.168.1.50:2283/", "panel.example.com")).toBe(
      "http://panel.example.com:2283",
    );
  });

  it("leaves public URLs and LAN-to-LAN URLs untouched", () => {
    expect(resolveReachableUrl("https://app.example.com", "43.157.243.48")).toBe(
      "https://app.example.com",
    );
    expect(resolveReachableUrl("http://192.168.1.50:2283", "192.168.1.10")).toBe(
      "http://192.168.1.50:2283",
    );
  });
});
