# Repository instructions

Before any change, read [DEVELOPMENT_HANDOVER.md](DEVELOPMENT_HANDOVER.md) in full. It is the living source of agreed requirements, priorities, known issues and testing status.

- Work directly on main only. Do not create branches, beta releases or pull requests unless Turi explicitly approves. Never force-push; inspect current head and preserve concurrent work.
- Use coherent, reversible commits. Include an update to DEVELOPMENT_HANDOVER.md in every functional change commit, recording what changed, affected files, tests actually run and results, outstanding issues and plain-language operator tests. Reference the relevant handover stage in the commit message.
- Prioritise timing accuracy, data integrity and offline operation. Preserve existing functionality and saved data. Do not invent requirements or silently change agreed behavior.
- Run available automated checks and review connected code paths. Hardware-only tests may be left for Turi with clear expected results; never claim they passed without evidence. Do not unnecessarily block the remaining programme on hardware availability.
- Keep operator-facing explanations concise and practical. Report blockers, limitations and decisions not explicitly approved.
