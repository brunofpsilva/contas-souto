import { describe, expect, test } from "vitest";
import { isLocalDatabase, sslFor } from "../src/db/ssl.mjs";

describe("sslFor", () => {
  test("Railway private network and local: no SSL", () => {
    expect(sslFor("postgresql://u:p@postgres.railway.internal:5432/railway")).toBe(false);
    expect(sslFor("postgres://u:p@localhost:5432/x")).toBe(false);
  });
  test("public address: SSL required", () => {
    expect(sslFor("postgresql://u:p@abc.proxy.rlwy.net:25818/railway")).toBe("require");
  });
  test("sslmode in the URL wins", () => {
    expect(sslFor("postgresql://u:p@abc.proxy.rlwy.net:25818/railway?sslmode=disable")).toBe(false);
    expect(sslFor("postgresql://u:p@ep-x-pooler.aws.neon.tech/neondb?channel_binding=require&sslmode=require")).toBe("require");
    expect(sslFor("postgres://u:p@localhost:5432/x?sslmode=require")).toBe("require");
  });
});

describe("isLocalDatabase", () => {
  test("only this machine counts as local", () => {
    expect(isLocalDatabase("postgres://u:p@localhost:5432/x")).toBe(true);
    expect(isLocalDatabase("postgres://u:p@127.0.0.1:54329/postgres")).toBe(true);
    expect(isLocalDatabase("postgres://u:p@[::1]:5432/x")).toBe(true);
    expect(isLocalDatabase("postgresql://u:p@ep-x-pooler.aws.neon.tech/neondb?sslmode=require")).toBe(false);
    expect(isLocalDatabase("postgresql://u:p@postgres.railway.internal:5432/railway")).toBe(false);
    expect(isLocalDatabase("postgres://u:p@localhost.evil.com:5432/x")).toBe(false);
  });
});
