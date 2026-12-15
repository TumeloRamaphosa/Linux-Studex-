// Minimal JSON-schema subset validator (type, enum, required, properties, items,
// pattern, minimum, maximum, minLength, $ref to #/definitions). No dependencies.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const schema = JSON.parse(readFileSync(path.join(here, '..', 'model', 'schema.json'), 'utf8'));

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const typeMatches = (want, v) => {
  const t = typeOf(v);
  return want === t || (want === 'number' && t === 'integer');
};

export function validate(value, def, where = '$', errors = []) {
  if (typeof def === 'string') def = schema.definitions[def];
  if (def.$ref) def = schema.definitions[def.$ref.replace('#/definitions/', '')];
  if (def.type) {
    const types = Array.isArray(def.type) ? def.type : [def.type];
    if (!types.some((t) => typeMatches(t, value))) {
      errors.push(`${where}: expected ${types.join('|')}, got ${typeOf(value)}`);
      return errors;
    }
  }
  if (def.enum && !def.enum.includes(value)) errors.push(`${where}: ${JSON.stringify(value)} not in ${def.enum.join(', ')}`);
  if (typeof value === 'string') {
    if (def.pattern && !new RegExp(def.pattern).test(value)) errors.push(`${where}: does not match ${def.pattern}`);
    if (def.minLength && value.length < def.minLength) errors.push(`${where}: shorter than ${def.minLength}`);
    if (def.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors.push(`${where}: not a YYYY-MM-DD date`);
    if ((def.format === 'date' || def.format === 'date-time') && Number.isNaN(Date.parse(value))) errors.push(`${where}: not a valid date`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) errors.push(`${where}: not a finite number`);
  if (typeof value === 'number') {
    if (def.minimum !== undefined && value < def.minimum) errors.push(`${where}: below ${def.minimum}`);
    if (def.maximum !== undefined && value > def.maximum) errors.push(`${where}: above ${def.maximum}`);
  }
  if (typeOf(value) === 'object') {
    for (const k of def.required || []) if (!(k in value)) errors.push(`${where}: missing ${k}`);
    for (const [k, sub] of Object.entries(def.properties || {})) if (k in value) validate(value[k], sub, `${where}.${k}`, errors);
  }
  if (Array.isArray(value) && def.items) value.forEach((v, i) => validate(v, def.items, `${where}[${i}]`, errors));
  return errors;
}

export function assertValid(value, defName, where) {
  const errors = validate(value, defName, where || defName);
  if (errors.length) throw new Error(`Invalid ${defName}:\n  ${errors.join('\n  ')}`);
  return value;
}
