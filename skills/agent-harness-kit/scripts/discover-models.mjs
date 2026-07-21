#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { isValidModelId } from './lib/agent-model-assignment.mjs';

const execFileAsync = promisify(execFile);
const SUPPORTED_PROVIDER = 'opencode';
const USAGE = 'Usage: node scripts/discover-models.mjs --repo <path> --provider opencode [--json]';

function parseCliArgs(argv) {
  const args = { json: false, provider: null, repo: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (value === '--provider' || value === '--repo') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) throw new Error(`Missing required ${value} <value> argument.`);
      args[value.slice(2)] = nextValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  if (!args.provider) throw new Error('Missing required --provider <provider> argument.');
  return args;
}

async function getPathKind(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isDirectory()) return 'directory';
    if (stats.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function buildUnavailable(warning) {
  return {
    mode: 'discover-models',
    models: [],
    provider: SUPPORTED_PROVIDER,
    source: 'unavailable',
    status: 'unavailable',
    warnings: [warning],
  };
}

function parseModelsOutput(stdout) {
  const matches = stdout.match(/[A-Za-z0-9._-]+\/[^\s|]+/gu) ?? [];
  const models = [...new Set(matches.filter((candidate) => isValidModelId(candidate)))].sort((left, right) => left.localeCompare(right));
  return models;
}

export async function discoverModels({ provider, repoPath }) {
  if (provider !== SUPPORTED_PROVIDER) {
    throw new Error(`Unsupported provider: ${provider}. Supported providers: ${SUPPORTED_PROVIDER}`);
  }

  try {
    const { stdout } = await execFileAsync('opencode', ['models'], {
      cwd: repoPath,
      maxBuffer: 1024 * 1024,
      timeout: 5000,
    });
    const models = parseModelsOutput(stdout);
    if (models.length === 0) {
      return buildUnavailable('OpenCode model discovery output could not be parsed safely. Continue with a manual model list or provider defaults.');
    }
    return {
      mode: 'discover-models',
      models,
      provider,
      source: 'opencode_models',
      status: 'available',
      warnings: [],
    };
  } catch (error) {
    const reason = error?.code === 'ENOENT'
      ? 'OpenCode model discovery is unavailable because the opencode CLI was not found. Continue with a manual model list or provider defaults.'
      : error?.killed
        ? 'OpenCode model discovery timed out. Continue with a manual model list or provider defaults.'
        : 'OpenCode model discovery failed. Continue with a manual model list or provider defaults.';
    return buildUnavailable(reason);
  }
}

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const repoPath = resolve(args.repo);
  if ((await getPathKind(repoPath)) !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    report = await discoverModels({ provider: args.provider, repoPath });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  const lines = [
    `Provider: ${report.provider}`,
    `Status: ${report.status}`,
    `Source: ${report.source}`,
    `Models: ${report.models.length > 0 ? report.models.join(', ') : 'none'}`,
  ];
  for (const warning of report.warnings) lines.push(`Warning: ${warning}`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
