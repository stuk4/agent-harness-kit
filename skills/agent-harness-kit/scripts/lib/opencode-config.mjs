export const OPENCODE_CONFIG_SCHEMA_URL = 'https://opencode.ai/config.json';
export const OPENCODE_LSP_CONFIG_PATH = 'opencode.json';
export const OPENCODE_LSP_CONFIG_TEMPLATE_PATH = 'templates/providers/opencode/opencode.json.tmpl';
export const OPENCODE_JSONC_CONFIG_PATH = 'opencode.jsonc';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createMinimalOpenCodeLspConfig() {
  return {
    $schema: OPENCODE_CONFIG_SCHEMA_URL,
    lsp: true,
  };
}

export function formatMinimalOpenCodeLspConfig() {
  return `${JSON.stringify(createMinimalOpenCodeLspConfig(), null, 2)}\n`;
}

export function parseOpenCodeConfig(text, filePath = OPENCODE_LSP_CONFIG_PATH) {
  try {
    return { errors: [], value: JSON.parse(text) };
  } catch {
    return { errors: [`${filePath} must be valid JSON.`], value: null };
  }
}

export function validateMinimalOpenCodeLspConfig(value, filePath = OPENCODE_LSP_CONFIG_PATH) {
  if (!isPlainObject(value)) {
    return [`${filePath} must be a JSON object.`];
  }

  const expectedKeys = ['$schema', 'lsp'];
  const actualKeys = Object.keys(value).sort((left, right) => left.localeCompare(right));
  if (actualKeys.length !== expectedKeys.length || actualKeys.some((key, index) => key !== expectedKeys[index])) {
    return [`${filePath} must contain only "$schema" and "lsp" properties.`];
  }

  const errors = [];
  if (value.$schema !== OPENCODE_CONFIG_SCHEMA_URL) {
    errors.push(`${filePath} must set "$schema" to "${OPENCODE_CONFIG_SCHEMA_URL}".`);
  }
  if (value.lsp !== true) {
    errors.push(`${filePath} must set "lsp" to true.`);
  }
  return errors;
}
