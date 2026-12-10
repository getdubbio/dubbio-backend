export default {
  "*.ts": [
    "oxlint --type-aware --fix",
    "prettier --write",
    // A function ignores the staged file list: tsc must check the whole project.
    () => "pnpm typecheck",
  ],
  "*.md": "prettier --write",
};
