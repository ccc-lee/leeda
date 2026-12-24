# AGENTS.md

leeda: an EDA toolchain in Lee, with Lee as the HDL. Roadmap and version table: `doc/roadmap.md` (Chinese).
Lee is not Lean: read `/Users/Shared/ccc/2027/lee/skills/lee/SKILL.md` (or the installed lee skill) first.

- `src/Leeda/Ir.lee` word-level IR and its semantics (`Expr.eval`, `Module.step`) — the reference every tool must agree with.
- `src/Leeda/Hdl.lee` the DSL (`Sig n`, `Build`); `Sim.lee` simulator and test benches; `Verilog.lee` IR → Verilog;
  `Driver.lee` the subcommands, run inside the program generated from a design file; `src/Main.lee` the `leeda` command.
- Lee quirks met so far: `where` helpers cannot call the function they belong to; a `def X.check` makes `.check` inside
  it resolve to itself; `match` on strings in `do` may fail (`BEq String` literal patterns) — use `if`; `let` bound
  before a `match` cannot depend on it; contracts need `ensures` with `requires`; an `if … then … else` whose `else` is on the next line must line up with the `if` (or put it on one line); no `let rec`; `show` and `cases h : e` are unavailable.
- Lee keeps changing (its runtime can be mid-edit: then `LEEDA_VM=1 ./test.sh --quick` avoids `lee build`): run `./test.sh` with the newest lee (`LEE=/Users/Shared/ccc/2027/lee/target/debug/lee`) before each
  commit; never edit the lee repo — write needs into `doc/lee-requests.md`.
- Commits: `<area>: <what changed>`, one per version; mark the version ✅ in the roadmap.
