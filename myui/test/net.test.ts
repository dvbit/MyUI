import { expect, test } from "bun:test";
import { plainIp } from "../src/server/net";

test("IPv4-mapped IPv6 addresses compare as plain IPv4", () => {
  expect(plainIp("::ffff:172.30.32.2")).toBe("172.30.32.2");
  expect(plainIp("::FFFF:172.30.32.2")).toBe("172.30.32.2");
  expect(plainIp("172.30.32.2")).toBe("172.30.32.2");
  expect(plainIp("fe80::1")).toBe("fe80::1");
  expect(plainIp(undefined)).toBeUndefined();
});
