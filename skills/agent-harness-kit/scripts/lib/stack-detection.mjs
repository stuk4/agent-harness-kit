const BACKEND_DEPENDENCIES = ['@nestjs/core', 'express', 'fastify', 'hapi', 'hono', 'koa', 'mongoose', 'prisma', 'sequelize', 'typeorm'];
const FRONTEND_DEPENDENCIES = ['@angular/core', 'astro', 'next', 'nuxt', 'preact', 'react', 'react-dom', 'solid-js', 'svelte', 'vue'];
const BACKEND_PATHS = ['api/', 'app/api/', 'backend/', 'functions/', 'pages/api/', 'server/', 'src/api/', 'src/server/'];
const FRONTEND_PATHS = ['components/', 'pages/', 'public/', 'src/components/', 'src/pages/', 'src/ui/'];

function getDependencyNames(packageJson) {
  return new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) => Object.keys(packageJson?.[field] ?? {})));
}

function collectSignals({ dependencyNames, hasPath, scriptsText, paths, dependencies, regex }) {
  const signals = [];
  for (const dependency of dependencies) {
    if (dependencyNames.has(dependency)) signals.push(`dependency:${dependency}`);
  }
  for (const relativePath of paths) {
    if (hasPath(relativePath)) signals.push(`path:${relativePath}`);
  }
  if (regex.test(scriptsText)) signals.push('scripts');
  return signals;
}

export function detectRepoType({ packageJson, hasPath }) {
  const dependencyNames = getDependencyNames(packageJson);
  const scriptsText = Object.values(packageJson?.scripts ?? {}).join('\n');
  const backendSignals = collectSignals({
    dependencyNames,
    hasPath,
    scriptsText,
    paths: BACKEND_PATHS,
    dependencies: BACKEND_DEPENDENCIES,
    regex: /\b(express|fastify|hono|koa|nest|node\s+(server|src\/server)|prisma|sequelize|tsx\s+(api|server|src\/api|src\/server)|typeorm)\b/i,
  });
  const frontendSignals = collectSignals({
    dependencyNames,
    hasPath,
    scriptsText,
    paths: FRONTEND_PATHS,
    dependencies: FRONTEND_DEPENDENCIES,
    regex: /\b(astro|next|nuxt|react-scripts|vite|webpack-dev-server)\b/i,
  });
  let repoType = 'generic';
  if (backendSignals.length > 0 && frontendSignals.length > 0) repoType = 'fullstack';
  else if (backendSignals.length > 0) repoType = 'backend';
  else if (frontendSignals.length > 0) repoType = 'frontend';
  return { repoType, backendSignals, frontendSignals };
}
