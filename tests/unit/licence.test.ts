import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The licence keeps all rights, the judging grant and the showcase grant the official terms describe
// ("Kipps.AI may showcase winning and selected submissions on its channels with attribution. No commercial
// rights are transferred."), and the README badge and Licence section say the same thing.
const root = join(__dirname, "..", "..");
const licence = readFileSync(join(root, "LICENSE"), "utf8");
const readme = readFileSync(join(root, "README.md"), "utf8");

describe("licence", () => {
  it("keeps all rights reserved and both grants", () => {
    expect(licence).toMatch(/All rights reserved/);
    expect(licence).toMatch(/may view, run and evaluate this repository/);
    expect(licence).toMatch(/Kipps\.AI may showcase this repository, its demo video and its screenshots/);
    expect(licence).toMatch(/with attribution/);
    expect(licence).toMatch(/No other rights, including commercial rights, are granted/);
  });

  it("is not an open-source licence", () => {
    expect(licence).not.toMatch(/MIT License|Apache License|Permission is hereby granted/i);
  });

  it("README badge and section name the showcase grant", () => {
    const badge = readme.match(/badge\/licen[cs]e-([^"]+)-181818" alt="([^"]+)"/);
    expect(badge).not.toBeNull();
    expect(decodeURIComponent(badge![1])).toMatch(/all rights reserved.*judging.*showcase/);
    expect(badge![2]).toMatch(/showcase/);
    const section = readme.split("## Licence")[1] ?? "";
    expect(section).toMatch(/showcase/);
    expect(section).toMatch(/no other rights, including commercial rights/i);
  });
});
