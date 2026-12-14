import { describe, it, expect } from "vitest";
import {
  buildUserImportOptions,
  parseScryptHashConfig,
  toUserImportRecord,
  validateAuthMigrationGuard,
} from "./migrate-auth-users";

describe("Migration Firebase Auth SCRYPT (scripts/migrate-auth-users.ts)", () => {
  it("parseScryptHashConfig accepte camelCase et snake_case et construit les options SCRYPT", () => {
    const cfgCamel = parseScryptHashConfig({
      signerKey: "AQIDBA==",
      saltSeparator: "Bw==",
      rounds: 8,
      memCost: 14,
    });
    expect(cfgCamel).toEqual({
      signerKey: "AQIDBA==",
      saltSeparator: "Bw==",
      rounds: 8,
      memCost: 14,
    });

    const opts = buildUserImportOptions(cfgCamel);
    expect(opts.hash.algorithm).toBe("SCRYPT");
    expect(Buffer.isBuffer(opts.hash.key)).toBe(true);
    expect(Buffer.isBuffer(opts.hash.saltSeparator)).toBe(true);
    expect(opts.hash.rounds).toBe(8);
    expect(opts.hash.memoryCost).toBe(14);

    const cfgSnake = parseScryptHashConfig({
      base64_signer_key: "AQIDBA==",
      base64_salt_separator: "Bw==",
      rounds: 8,
      mem_cost: 14,
    });
    expect(cfgSnake).toEqual(cfgCamel);
  });

  it("rejette un hash-config incomplet ou invalide sans fuite de clé", () => {
    expect(() =>
      parseScryptHashConfig({
        signerKey: "not-valid-base64!!!",
        saltSeparator: "Bw==",
        rounds: 8,
        memCost: 14,
      })
    ).toThrow(/signerKey/);

    expect(() =>
      parseScryptHashConfig({
        signerKey: "AQIDBA==",
        saltSeparator: "Bw==",
        rounds: 0,
        memCost: 14,
      })
    ).toThrow(/rounds/);
  });

  it("convertit un enregistrement firebase-tools auth:export en UserImportRecord avec UID, hash, salt et claims", () => {
    const rec = toUserImportRecord({
      localId: "uid-123",
      email: "  USER@Test.mg ",
      emailVerified: true,
      passwordHash: "AQID",
      salt: "BAUG",
      disabled: false,
      customAttributes: JSON.stringify({ tenantId: "okalodge", role: "reception" }),
    });

    expect(rec?.uid).toBe("uid-123");
    expect(rec?.email).toBe("user@test.mg");
    expect(rec?.customClaims).toEqual({ tenantId: "okalodge", role: "reception" });
    expect(Buffer.isBuffer(rec?.passwordHash)).toBe(true);
    expect(Buffer.isBuffer(rec?.passwordSalt)).toBe(true);
  });

  it("garde anti-prod : bloque resi-pro sans --allow-prod-explicit et active dry-run par défaut", () => {
    expect(() =>
      validateAuthMigrationGuard(
        ["--import-target", "--project=resi-pro", "--confirm"],
        { FIREBASE_SERVICE_ACCOUNT_KEY: JSON.stringify({ project_id: "resi-pro" }) }
      )
    ).toThrow(/production/);

    const dry = validateAuthMigrationGuard(
      ["--import-target", "--project=reshpro-staging"],
      { FIREBASE_SERVICE_ACCOUNT_KEY: JSON.stringify({ project_id: "reshpro-staging" }) }
    );
    expect(dry.mode).toBe("import-target");
    expect(dry.isDryRun).toBe(true);
    expect(dry.projectId).toBe("reshpro-staging");
  });
});
