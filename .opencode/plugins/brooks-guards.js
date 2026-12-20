// OpenCode twin of the Claude Code PreToolUse hooks (OpenCode 2.x plugin format: default export with id + setup).
// Reuses merge-gate.py and every scripts/guard-*.py of the repo, so a rule is written once. A guard that answers
// deny or ask stops the command. Found by the first real OpenCode test (20 Dec 2026): the old named-export format is not loaded.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const guardsIn = (dir) => {
  const d = path.join(dir, "scripts");
  const names = existsSync(d) ? readdirSync(d).filter((n) => /^guard-.*\.py$/.test(n) || n === "merge-gate.py") : [];
  return names.sort().map((n) => path.join(dir, "scripts", n));
};

export default {
  id: "brooks.guards",
  async setup(ctx) {
    const directory = ctx.location.directory;
    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool !== "shell" && event.tool !== "bash") return;
      const command = event.input?.command ?? "";
      for (const file of guardsIn(directory)) {
        const r = spawnSync("python3", [file], {
          input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
          encoding: "utf8",
        });
        let d;
        try { d = JSON.parse(r.stdout || "{}").hookSpecificOutput; } catch { continue; } // a broken guard fails open, like the Claude hook
        if (d && (d.permissionDecision === "deny" || d.permissionDecision === "ask")) {
          throw new Error(d.permissionDecisionReason || `blocked by ${path.basename(file)}`);
        }
      }
    });
  },
};
