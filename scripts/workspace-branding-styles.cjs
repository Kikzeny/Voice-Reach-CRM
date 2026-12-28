const fs = require("node:fs");
require("postcss")([require("@tailwindcss/postcss")({ base: process.cwd() })])
  .process(fs.readFileSync("app/globals.css", "utf8"), {
    from: "app/globals.css",
  })
  .then((r) =>
    fs.writeFileSync(
      "/tmp/workspace-branding.css",
      r.css +
        "\n" +
        fs.readFileSync("components/settings/settings-premium.css", "utf8") +
        "\n" +
        fs.readFileSync("components/branding/workspace-branding.css", "utf8"),
    ),
  )
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
