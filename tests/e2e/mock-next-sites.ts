import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";

const root = process.cwd();

async function startSite(
  app: "dashboard" | "storefront",
  port: number,
  apiPort: number,
): Promise<ChildProcess> {
  const directory = join(root, "apps", app);
  const child = spawn(
    process.execPath,
    [
      join(directory, "node_modules", "next", "dist", "bin", "next"),
      "start",
      "--port",
      String(port),
    ],
    {
      cwd: directory,
      env: { ...process.env, API_URL: `http://127.0.0.1:${apiPort}/api/v1` },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  for (const stream of [child.stdout, child.stderr])
    stream?.on("data", (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-4000);
    });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`${app} mock site exited early: ${output}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1000),
      });
      await response.body?.cancel();
      return child;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  child.kill();
  throw new Error(`${app} mock site did not start on ${port}: ${output}`);
}

export async function startMockSites(
  apiPort: number,
): Promise<() => Promise<void>> {
  const children: ChildProcess[] = [];
  try {
    children.push(await startSite("dashboard", 3341, apiPort));
    children.push(await startSite("storefront", 3342, apiPort));
  } catch (error) {
    for (const child of children) child.kill();
    throw error;
  }
  return async () => {
    await Promise.all(
      children.map(
        (child) =>
          new Promise<void>((resolve) => {
            if (child.exitCode !== null || child.signalCode !== null)
              return resolve();
            child.once("exit", () => resolve());
            child.kill();
          }),
      ),
    );
  };
}
