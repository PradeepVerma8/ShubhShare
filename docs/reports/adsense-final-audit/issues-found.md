# Findings

The earlier live scan reported 100 ad loaders and three contradictory notices. The starting workspace already had a central gate, shared disclosures and no global loader in the sampled HTML. Production drift remains unresolved.

1. A local veto was checked only after loading the consent adapter.
2. A late consent callback could activate the slot after navigation or withdrawal. No per-element guard protected against duplicate script inclusion.
3. EC2 Compose omitted the manual ads and ownership settings.
4. One-Time QR fell through to the action editor and rendered a second preview.
5. Its preview omitted PIN and attachment validation and multi-use wording.
6. General QuickEvent instructions implied every guest needs a PIN.
7. Privacy wording lacked EC2 context, missing-photo retention and explicit non-personalized cookie information.
8. The homepage lacked a compact workflow selection guide.
9. Ten QR workspaces needed specific usage and safety guidance.

10. The build check found an out-of-date How It Works stylesheet reference.
11. The design test expected the legacy convert key.
12. The size-target test expected compression failure advice for an unchanged image already below the limit.
13. The previous production loader and disclosure reports differ from the inspected workspace. The release deployed at the domain remains unverified.
14. Local Lighthouse performance fell below the requested 95 target during testing.

These are grouped engineering findings, not a count of Google policy violations. Items 13 and 14 remain open for production review.
