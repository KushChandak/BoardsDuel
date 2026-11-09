import csv

GRADE_11 = {
    # chemistry
    "basics_of_organic_chemistry", "chemical_bonding_&_molecular_structure",
    "chemical_equilibrium", "hydrocarbons", "ionic_equilibrium",
    "periodic_table_&_periodicity", "redox_reactions", "thermodynamics",
    # math
    "binomial_theorem", "circle", "complex_numbers", "ellipse", "functions",
    "hyperbola", "logarithm", "parabola", "permutations_and_combinations",
    "quadratic_equation_and_inequalities", "sequences_and_series",
    "sets_and_relations", "straight_lines_and_pair_of_straight_lines",
    "trigonometric_ratio_and_identites",
    # physics
    "center_of_mass_and_collision", "circular_motion", "gravitation",
    "heat_and_thermodynamics", "laws_of_motion", "motion_in_a_plane",
    "motion_in_a_straight_line", "properties_of_matter", "rotational_motion",
    "simple_harmonic_motion", "units_measurements", "vector_algebra", "waves",
}
GRADE_12 = {
    # chemistry
    "alcohols_phenols_and_ethers", "aldehydes_ketones_and_carboxylic_acids",
    "chemical_kinetics_and_nuclear_chemistry", "compounds_containing_nitrogen",
    "coordination_compounds", "d_and_f_block_elements", "electrochemistry",
    "haloalkanes_and_haloarenes", "p-block_elements", "salt_analysis", "solutions",
    # math
    "3d_geometry", "application_of_derivatives", "area_under_the_curves",
    "definite_integration", "differential_equations", "differentiation",
    "indefinite_integrals", "inverse_trigonometric_functions",
    "limits_continuity_and_differentiability", "matrices_and_determinants",
    "probability",
    # physics
    "atoms_and_nuclei", "capacitor", "current_electricity",
    "electromagnetic_waves", "electrostatics", "geometrical_optics",
    "magnetic_effect_of_current", "magnetic_properties_of_matter",
    "wave_optics",
}

with open("questions.csv", newline="", encoding="utf-8-sig") as f:
    reader = csv.DictReader(f)
    fields = [c for c in reader.fieldnames if c != "grade"] + ["grade"]
    rows = list(reader)

unmapped = set()
for r in rows:
    ch = r["chapter"]
    if ch in GRADE_11:
        r["grade"] = 11
    elif ch in GRADE_12:
        r["grade"] = 12
    else:
        unmapped.add(ch)

if unmapped:
    raise SystemExit(f"Chapters with no grade: {sorted(unmapped)}")

with open("questions.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    w.writerows(rows)

print("done:", sum(r["grade"] == 11 for r in rows), "rows in 11,",
      sum(r["grade"] == 12 for r in rows), "rows in 12")