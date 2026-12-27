# docs/contributing/

A map of craft's own contributor-facing trees — how the pipeline's own history is recorded,
and where a craft run writes its own artifacts.

| Path | Holds |
|---|---|
| [`RULINGS.md`](RULINGS.md) | the rulings register: one line per settled decision |
| [`design/`](design/) | feature design docs |
| [`plan/`](plan/) | parted TDD implementation plans |
| [`lessons/`](lessons/) | evidence-backed lessons harvested by the lessons phase |
| [`specs/`](specs/) | port contract specs, together with the proof-of-concept records that grounded them |
| [`archive/`](archive/) | closed, dated program docs |
| [`prd/`](prd/) | legacy product/design/plan docs absorbed from craft's early history |
| [`DOD.md`](DOD.md) | craft's own Definition of Done |
| [`DOCTRINE.md`](DOCTRINE.md) | principles distilled from the owner's rulings, cited by the decisions phase when it adopts a recommendation |
| [`maintainer-smokes.md`](maintainer-smokes.md) | on-demand, non-CI release smokes run by hand, and the behavioural eval suite |
| [`review-tests-only.md`](review-tests-only.md) | what the `tests` reviewer of a craft run on this repository reads: the check for added rule sentences that no test protects |
| [`releasing.md`](releasing.md) | how a release is cut: choosing the bump, the changelog section, the version bump, and the maintainer's tag |
| [`metrics-baseline.report.json`](metrics-baseline.report.json) | committed telemetry baseline compared against on each run |

`.claude/workflow.md` declares `paths.design`, `paths.rulings`, `paths.plan`, `paths.lessons`, `paths.dod`, and `paths.doctrine`
pointing at the trees above, so a craft run on this repository writes its own new design
docs, decisions, and plans directly into them.
