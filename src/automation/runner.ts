// Studio saved-file worker: one request on stdin, one reply on stdout. No paths or modules come from input.
import { stdin, stdout } from "node:process";
import { runCommand } from "./commands";
try {
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) chunks.push(chunk as Buffer);
  const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const encoded = JSON.stringify(runCommand(request.command, request.content, request.arguments));
  if (Buffer.byteLength(encoded) > 8 * 1024 * 1024) throw new Error("Result exceeds the automation size limit.");
  stdout.write(encoded);
} catch (error) {
  stdout.write(JSON.stringify({ error: error instanceof Error ? error.message : "Aether IO command failed." }));
}
