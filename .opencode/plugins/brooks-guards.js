// OpenCode twin of the Claude Code PreToolUse hooks: reuses the same scripts (scripts/merge-gate.py, scripts/guard-*.py)
// when the repo has them, so a rule is written once. A guard that answers deny or ask stops the command here.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

// merge-gate.py plus every scripts/guard-*.py (guard-db, guard-cad, ...), the same files the Claude hooks run.
const guardsIn = (dir) => {
  const d = path.join(dir, "scripts");
  const names = existsSync(d) ? readdirSync(d).filter((n) => /^guard-.*\.py$/.test(n) || n === "merge-gate.py") : [];
  return names.sort().map((n) => `scripts/${n}`);
};

export const BrooksGuards = async ({ directory }) => ({
  "tool.execute.before": async (input, output) => {
    if (input.tool !== "bash") return;
    const command = output.args?.command ?? "";
    for (const g of guardsIn(directory)) {
      const file = path.join(directory, g);
      if (!existsSync(file)) continue;
      const r = spawnSync("python3", [file], {
        input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
        encoding: "utf8",
      });
      let d;
      try { d = JSON.parse(r.stdout || "{}").hookSpecificOutput; } catch { continue; } // a broken guard fails open, like the Claude hook
      if (d && (d.permissionDecision === "deny" || d.permissionDecision === "ask")) {
        throw new Error(d.permissionDecisionReason || `blocked by ${g}`);
      }
    }
  },
});
