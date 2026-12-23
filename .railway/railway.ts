// Railway Infrastructure as Code: describes our Railway services.
// Railway does NOT read this during deploys. It is applied from the CLI:
//   railway config plan    (preview changes, read-only)
//   railway config apply   (push these settings to Railway)
// Docs: https://docs.railway.com/infrastructure-as-code
import { defineRailway, github, project, service } from "railway/iac";

// This file manages only the resources it declares ("server" partial).
export const partial = "server";

export default defineRailway(() => {
  const server = service("server", {
    // Auto-deploy from GitHub on every push to the default branch.
    source: github("SanjayS1ngh/krikbuzz-live"),
    build: { buildCommand: "npm run build", buildEnvironment: "V3", builder: "RAILPACK" },
    // node directly, not "npm start": npm swallows the stop signal (SIGTERM),
    // so our clean shutdown (release the simulator lock, tell fans to reconnect) never ran.
    start: "node server/src/index.js",
    // Railway only routes traffic to a new deploy once this returns 200.
    healthcheck: "/api/health",
    healthcheckTimeout: 60,
    // Singapore: the closest Railway region to fans in India (lower latency).
    replicas: { "asia-southeast1-eqsg3a": 1 },
  });

  return project("krikbuzz-live", {
    // Variables (secrets) are set in Railway, not in this file.
    variables: { managed: false },
    resources: [server],
  });
});
