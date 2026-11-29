import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_COHORT_CHOICES } from "../../shared/cohort.ts";
import {
  coordinatorChoices,
  coordinatorPreview,
  divisionMatchesAssigned,
  findCoordinator,
} from "../../shared/coordinators.ts";
import { scopeForSavedFaculty } from "../../shared/facultySession.ts";

describe("class coordinators", () => {
  it("matches each coordinator to the cohorts they were given", () => {
    const expect = [
      ["Ms. Harshita Deshmukh", ["Andrew NG", "Sam Altman 2025"]],
      ["Kashmira Thakur", ["Jerry Sanders", "Larry Page 2025"]],
      ["Dr. Vyoma Amravat", ["Jeff Bezos 2025", "Steve Jobs (AI/DS)", "Steve Jobs (Cyber-Sec)"]],
      ["Apeksha Phapale", ["Tim Cook", "Elon Musk 2024"]],
      ["Prof. Gaurav Deshmukh", ["Demis Hassabis 2025", "Jensen Huang 2024"]],
    ] as const;

    for (const [name, divisions] of expect) {
      const person = findCoordinator(name);
      assert.ok(person, name);
      const owned = coordinatorChoices(DEFAULT_COHORT_CHOICES, person).map((choice) => choice.division);
      assert.deepEqual(owned, [...divisions]);
    }
  });

  it("matches Hardik by name when the directory adds a title", () => {
    const person = findCoordinator("Mr. Hardik Kadam");
    assert.equal(person?.name, "Hardik Kadam");
    const owned = coordinatorChoices(DEFAULT_COHORT_CHOICES, person!).map((choice) => choice.division);
    assert.deepEqual(owned, ["Mark Zuckerberg"]);
  });

  it("does not treat another Deshmukh as Harshita", () => {
    assert.equal(findCoordinator("Harshita Deshmukh")?.name, "Harshita Deshmukh");
    assert.equal(findCoordinator("Gaurav Deshmukh")?.name, "Gaurav Deshmukh");
    assert.equal(findCoordinator("Prof. Harshal"), undefined);
    assert.equal(findCoordinator("All faculty"), undefined);
  });

  it("matches by name only", () => {
    assert.equal(findCoordinator("Prof. Amaan"), undefined);
    assert.equal(findCoordinator("Kashmira Thakur")?.name, "Kashmira Thakur");
    assert.equal(findCoordinator(""), undefined);
  });

  it("folds a year and a track into the assigned cohort", () => {
    assert.equal(divisionMatchesAssigned("Sam Altman 2025", "Sam Altman"), true);
    assert.equal(divisionMatchesAssigned("Steve Jobs (AI/DS)", "Steve Jobs"), true);
    assert.equal(divisionMatchesAssigned("Andrew NG", "Andrew NG"), true);
    assert.equal(divisionMatchesAssigned("Jerry Sanders", "Tim Cook"), false);
  });

  it("reopens a saved faculty sign-in on every sheet instead of the public home page", () => {
    assert.deepEqual(
      scopeForSavedFaculty({ token: "signed", role: "faculty", faculty: "Prof. Amaan" }),
      { all: true, faculty: "Prof. Amaan" },
    );
    assert.deepEqual(
      scopeForSavedFaculty({ token: "signed", role: "faculty", faculty: "Kashmira Thakur" }),
      { all: true, faculty: "Kashmira Thakur" },
    );
    assert.equal(scopeForSavedFaculty({ token: "", role: "faculty", faculty: "Prof. Amaan" }), null);
    assert.equal(scopeForSavedFaculty({ token: "signed", role: "student", faculty: "Prof. Amaan" }), null);
  });

  it("resolves a local preview id", () => {
    assert.equal(coordinatorPreview("kashmira")?.email, "kashmira@preview.local");
    assert.equal(coordinatorPreview("kashmira@preview.local")?.name, "Kashmira Thakur");
    assert.equal(coordinatorPreview("all")?.canSeeAllFaculty, true);
    assert.equal(coordinatorPreview("nobody"), undefined);
  });
});
