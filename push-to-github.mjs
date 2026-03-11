import { ReplitConnectors } from "@replit/connectors-sdk";
import fs from "fs";
import path from "path";

const connectors = new ReplitConnectors();
const OWNER = "shanio786";
const REPO = "devoriatech-site";
const BRANCH = "main";
const BASE = "/home/runner/workspace";

const EXCLUDE_DIRS = ["node_modules", ".git", "dist", ".local", ".cache", ".upm", "attached_assets"];
const EXCLUDE_FILES = [".DS_Store", ".replit", ".gitattributes", "replit.md", "package-lock.json", "push-to-github.mjs"];
const EXCLUDE_ROOT_PATTERNS = [/^about_/, /^contact_/, /^mobile_/, /^portfolio_/, /^why_choose_/, /\.tar\.gz$/, /\.zip$/];

const BINARY_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".ttf", ".eot", ".svg", ".mp4", ".webm"]);

function shouldInclude(filePath) {
  const rel = path.relative(BASE, filePath);
  const parts = rel.split(path.sep);
  if (parts.some(p => EXCLUDE_DIRS.includes(p))) return false;
  const fileName = path.basename(filePath);
  if (EXCLUDE_FILES.includes(fileName)) return false;
  if (parts.length === 1) {
    if (EXCLUDE_ROOT_PATTERNS.some(p => p.test(fileName))) return false;
  }
  return true;
}

function getAllFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDE_DIRS.includes(entry.name)) {
        results.push(...getAllFiles(full));
      }
    } else {
      if (shouldInclude(full)) results.push(full);
    }
  }
  return results;
}

async function ghApi(endpoint, options = {}) {
  const resp = await connectors.proxy("github", endpoint, options);
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`GitHub API ${resp.status}: ${text}`);
  }
  return JSON.parse(text);
}

async function createBlob(content, encoding) {
  return await ghApi(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, encoding }),
  });
}

async function main() {
  console.log("Collecting files...");
  const files = getAllFiles(BASE);
  console.log(`Found ${files.length} files to push`);

  console.log("Creating blobs...");
  const treeItems = [];
  const BATCH = 5;

  for (let i = 0; i < files.length; i += BATCH) {
    const batch = files.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(async (filePath) => {
      const rel = path.relative(BASE, filePath);
      const ext = path.extname(filePath).toLowerCase();
      const isBinary = BINARY_EXTS.has(ext);

      let content, encoding;
      if (isBinary) {
        content = fs.readFileSync(filePath).toString("base64");
        encoding = "base64";
      } else {
        content = fs.readFileSync(filePath, "utf-8");
        encoding = "utf-8";
      }

      const blob = await createBlob(content, encoding);
      return { path: rel, mode: "100644", type: "blob", sha: blob.sha };
    }));

    treeItems.push(...results);
    console.log(`  ${Math.min(i + BATCH, files.length)}/${files.length} blobs created`);
  }

  console.log("Creating tree...");
  const tree = await ghApi(`/repos/${OWNER}/${REPO}/git/trees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tree: treeItems }),
  });

  console.log("Creating commit...");
  const commit = await ghApi(`/repos/${OWNER}/${REPO}/git/commits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Initial commit - Devoria Tech website",
      tree: tree.sha,
    }),
  });

  console.log("Updating branch reference...");
  try {
    await ghApi(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sha: commit.sha, force: true }),
    });
  } catch (e) {
    await ghApi(`/repos/${OWNER}/${REPO}/git/refs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: commit.sha }),
    });
  }

  console.log(`\nDone! Code pushed to https://github.com/${OWNER}/${REPO}`);
}

main().catch(err => {
  console.error("Error:", err.message);
  process.exit(1);
});
