#!/usr/bin/env node
/*
 Copyright (c) 2026 WSO2 LLC. (http://www.wso2.com) All Rights Reserved.

 WSO2 LLC. licenses this file to you under the Apache License,
 Version 2.0 (the "License"); you may not use this file except
 in compliance with the License.
 You may obtain a copy of the License at

 http://www.apache.org/licenses/LICENSE-2.0

 Unless required by applicable law or agreed to in writing,
 software distributed under the License is distributed on an
 "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 KIND, either express or implied.  See the License for the
 specific language governing permissions and limitations
 under the License.
*/
/**
 * Generates, from the Store frontend sources, the data the Ballerina backend must match:
 *   - scheduler/modules/enrich/tables.bal   lookup tables as Ballerina constants
 *   - scheduler/tests/resources/golden.json expected outputs of the frontend functions
 *
 * Nothing is retyped by hand: the frontend modules are loaded and their own functions
 * produce the expected values. The frontend sources are not modified.
 *
 * Usage (from the repository root):  node tools/gen-tables.js [repoRoot]
 * Sources are read from, and the generated files written under, repoRoot (by default the
 * repository holding this script). Sources are in store/src/lib. Needs the `typescript` package from store/node_modules
 * (run `npm ci` in store/ first).
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const tsPath = require.resolve('typescript', { paths: [path.join(root, 'store')] });
const ts = require(tsPath);

const lib = (...p) => path.join(root, 'store', 'src', 'lib', ...p);

/** Loads a .ts or .js file as a CommonJS module, optionally appending extra code to expose private consts. */
function load(file, { append = '' } = {}) {
  let code = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.ts')) {
    code = ts.transpileModule(code, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;
  }
  code += `\n${append}\n`;
  const mod = new Module(file, null);
  mod.filename = file;
  mod.paths = Module._nodeModulePaths(path.dirname(file));
  mod._compile(code, file);
  return mod.exports;
}

const utils = load(lib('connector-utils', 'connector-utils.ts'), {
  append: 'module.exports.__tables = { DISPLAY_NAME_OVERRIDES, CAPITALIZATION_DICTIONARY };',
});
const miMapping = load(lib('mi-connector', 'mi-mapping.ts'));
const miOnly = load(lib('mi-connector', 'mi-only.ts'));
const popularity = load(lib('priority-catalogue', 'popularity-score.js'));
const interleave = load(lib('priority-catalogue', 'area-interleave.js'), {
  append: 'module.exports.__tables = { AREA_ALIASES, TYPE_ORDER, OTHER_TYPE_RANK };',
});

const { DISPLAY_NAME_OVERRIDES, CAPITALIZATION_DICTIONARY } = utils.__tables;
const { AREA_ALIASES, TYPE_ORDER, OTHER_TYPE_RANK } = interleave.__tables;

// ---- Ballerina output -------------------------------------------------------------------

const q = (s) => {
  if (/[^\x20-\x7e]/.test(s)) throw new Error(`non-ASCII string needs escaping: ${s}`);
  return JSON.stringify(s);
};
const sortedEntries = (obj) => Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const mapOfStrings = (obj) =>
  '{\n' +
  sortedEntries(obj)
    .map(([k, v]) => `    ${q(k)}: ${q(v)}`)
    .join(',\n') +
  '\n}';

if (TYPE_ORDER.Library === undefined) throw new Error('TYPE_ORDER has no Library rank');

// Wrap limit of the generated Ballerina code.
const MAX_LINE = 120;

/** A list literal, on one line if it fits after a short key, else one element per line. */
const list = (values, indent) => {
  const oneLine = `[${values.map(q).join(', ')}]`;
  if (indent.length + 'componentIds: '.length + oneLine.length <= MAX_LINE) return oneLine;
  return `[\n${values.map((v) => `${indent}    ${q(v)}`).join(',\n')}\n${indent}]`;
};

const mappingEntry = (key, ids) => {
  const oneLine = `    ${q(key)}: [${ids.map(q).join(', ')}]`;
  // The entry is followed by a comma, hence the strict comparison.
  if (oneLine.length < MAX_LINE) return oneLine;
  return `    ${q(key)}: [\n${ids.map((id) => `        ${q(id)}`).join(',\n')}\n    ]`;
};

const bal = `// Copyright (c) 2026 WSO2 LLC. (http://www.wso2.com) All Rights Reserved.
//
// WSO2 LLC. licenses this file to you under the Apache License,
// Version 2.0 (the "License"); you may not use this file except
// in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied.  See the License for the
// specific language governing permissions and limitations
// under the License.

// GENERATED by tools/gen-tables.js from the Store frontend sources. DO NOT EDIT.
// Re-run:  node tools/gen-tables.js
// Sources: store/src/lib/connector-utils/connector-utils.ts, store/src/lib/mi-connector/mi-mapping.ts,
//          store/src/lib/mi-connector/mi-only.ts, store/src/lib/priority-catalogue/area-interleave.js,
//          store/src/lib/priority-catalogue/popularity-score.js,
//          store/src/lib/connector-utils/hidden-packages.json, deprecated-packages.json

# Full package name (without org) to display name; highest priority in display-name resolution.
public final readonly & map<string> DISPLAY_NAME_OVERRIDES = ${mapOfStrings(DISPLAY_NAME_OVERRIDES)};

# Lower-case word to proper capitalisation, applied per dot-separated part of a package name.
public final readonly & map<string> CAPITALIZATION_DICTIONARY = ${mapOfStrings(CAPITALIZATION_DICTIONARY)};

# Lower-case "org/name" to the MI component ids that belong to it; the first id is the default.
public final readonly & map<string[]> MI_MAPPING = {
${sortedEntries(miMapping.MI_MAPPING)
  .map(([k, v]) => mappingEntry(k, v))
  .join(',\n')}
};

# Org used for MI connectors that have no Ballerina package.
public const string MI_ONLY_ORG = ${q(miOnly.MI_ONLY_ORG)};

# MI connectors that have no Ballerina package, in the frontend's order.
public final readonly & MiOnlyConnector[] MI_ONLY_CONNECTORS = [
${miOnly.MI_ONLY_CONNECTORS.map(
  (c) => `    {
        id: ${q(c.id)},
        name: ${q(c.name)},
        summary: ${q(c.summary)},
        componentIds: ${list(c.componentIds, '        ')}
    }`
).join(',\n')}
];

# Order the Areas are visited in each round of the default "Most Popular" view.
public final readonly & string[] AREA_ORDER = [
${interleave.AREA_ORDER.map((area) => `    ${q(area)}`).join(',\n')}
];

# Renamed Area tags that count as a listed Area.
public final readonly & map<string> AREA_ALIASES = ${mapOfStrings(AREA_ALIASES)};

# Package type tag to rank inside an Area (Connector first); other types rank after these.
public final readonly & map<int> TYPE_ORDER = {${Object.entries(TYPE_ORDER)
  .map(([k, v]) => `${q(k)}: ${v}`)
  .join(', ')}};

# Rank of a library inside an Area; libraries also have their own popularity floor.
public const int LIBRARY_TYPE_RANK = ${TYPE_ORDER.Library};

# Rank inside an Area of a package whose type is not in TYPE_ORDER.
public const int OTHER_TYPE_RANK = ${OTHER_TYPE_RANK};

# Lower-cased hidden packages (hidden-packages.json plus deprecated-packages.json): a bare
# name hides that name under every org, "org/name" hides one org's package.
public final readonly & map<boolean> HIDDEN_PACKAGES_LOWER = {
${[...new Set([...utils.HIDDEN_PACKAGES].map((e) => e.toLowerCase()))]
  .sort()
  .map((e) => `    ${q(e)}: true`)
  .join(',\n')}
};

# Minimum downloads per day for a package to take a turn in the Area rounds.
public const float MIN_RATE_PER_DAY = ${interleave.MIN_RATE_PER_DAY};

# Minimum downloads per day for a library to take a turn in the Area rounds.
public const float MIN_LIBRARY_RATE_PER_DAY = ${interleave.MIN_LIBRARY_RATE_PER_DAY};

# Weight of log10(download rate + 1) in the popularity score.
public const float RATE_WEIGHT = ${popularity.RATE_WEIGHT};

# Weight of log10(lifetime downloads + 1) in the popularity score.
public const float TOTAL_WEIGHT = ${popularity.TOTAL_WEIGHT};
`;

// ---- Golden data ------------------------------------------------------------------------

const golden = {
  _note: 'GENERATED by tools/gen-tables.js from the Store frontend functions. DO NOT EDIT.',
  displayName: [],
  metadata: [],
  normalize: [],
  hidden: [],
  popularity: [],
  interleave: [],
  miComponents: [],
};

const displayCase = (name, vendor, keywords) => ({
  name,
  vendor: vendor ?? null,
  keywords,
  expected: utils.getDisplayName(name, vendor ?? undefined, keywords),
});
for (const name of Object.keys(DISPLAY_NAME_OVERRIDES).sort()) {
  golden.displayName.push(displayCase(name, null, []));
}
[
  ['github', null, []],
  ['aws.s3', null, []],
  ['salesforce.pubsub', 'Salesforce', []],
  ['stripe', 'Stripe', []],
  ['openai.chat', 'OpenAI', []],
  ['hubspot.crm.contacts', 'HubSpot', []],
  ['foo.bar', null, []],
  ['foo.bar', 'Other', []],
  ['mycompany.widget', 'MyCompany Inc', []],
  ['x', null, []],
  ['custom.thing', null, ['Name/My Custom Thing']],
  ['custom.thing', null, ['Name/   ']],
  ['custom.thing', null, ['Area/Finance', 'Name/Padded Name  ']],
  ['mssql', null, []],
  ['ai.agent', null, []],
  // Only the first Name/ keyword counts.
  ['custom.thing', null, ['Name/ ', 'Name/Second Name']],
  // Dictionary words apply to every part; the vendor spelling only to the first.
  ['foo.api', null, []],
  ['foo.acme', 'ACME', []],
  // The dictionary wins over the vendor.
  ['stripe', 'STRIPE Inc', []],
  // Partial vendor matches, in both directions.
  ['acme', 'Acme Corp', []],
  ['acmecloud', 'Acme', []],
  ['', null, []],
].forEach(([n, v, k]) => golden.displayName.push(displayCase(n, v, k)));

[
  [],
  ['Area/Finance & Accounting', 'Vendor/Stripe', 'Type/Connector'],
  ['Area/Built-in', 'Type/Library'],
  ['Area/Communication', 'Area/Database', 'Vendor/Acme', 'Type/Connector', 'Type/Trigger'],
  ['Vendor/', 'Area/', 'Type/'],
  ['Some random keyword', 'Area/CRM & Sales'],
  ['Type/Other', 'Vendor/Other'],
  ['Vendor/First', 'Vendor/Second'],
  ['Vendor/', 'Vendor/Second'],
].forEach((keywords) =>
  golden.metadata.push({ keywords, expected: utils.parseConnectorMetadata(keywords) })
);

[
  'AWS SNS',
  'aws.sns',
  'a_b-c',
  '  Multiple   spaces ',
  '',
  'Foo..Bar',
  'Azure OpenAI',
  'x-y_z.w',
].forEach((text) => golden.normalize.push({ text, expected: utils.normalizeForSearch(text) }));

const hiddenCase = (org, name) => ({
  org: org ?? null,
  name,
  expected: utils.isHiddenPackage(org ? { organization: org, name } : { name }),
});
for (const entry of [...utils.HIDDEN_PACKAGES].sort()) {
  const [org, name] = entry.includes('/') ? entry.split('/') : ['ballerinax', entry];
  golden.hidden.push(hiddenCase(org, name));
  golden.hidden.push(hiddenCase(org.toUpperCase(), name.toUpperCase()));
  golden.hidden.push(hiddenCase(null, name));
}
[
  ['ballerinax', 'github'],
  ['ballerina', 'http'],
  ['other-org', 'github'],
  [null, 'not-a-hidden-package'],
].forEach(([org, name]) => golden.hidden.push(hiddenCase(org, name)));

[
  [null, null],
  [0, 0],
  [-3, -9],
  [5, 1000],
  [0.2, 50],
  [100, 100000],
  [null, 500],
  [12.5, null],
].forEach(([rate, total]) =>
  golden.popularity.push({
    rate: rate ?? null,
    total: total ?? null,
    expected: popularity.popularityScore(rate, total),
  })
);

const item = (name, keywords, rate) => ({ name, keywords, rate });
const items = [
  item('crm1', ['Area/CRM & Sales', 'Type/Connector'], 90),
  item('crm2', ['Area/CRM & Sales', 'Type/Connector'], 40),
  item('crmlib', ['Area/CRM & Sales', 'Type/Library'], 30),
  item('erp1', ['Area/ERP & Business Operations', 'Type/Connector'], 70),
  item('erpTrigger', ['Area/ERP & Business Operations', 'Type/Trigger'], 60),
  item('proto1', ['Area/Network & Protocols', 'Type/Connector'], 50),
  item('db1', ['Area/Database', 'Type/Connector'], 45),
  item('db2', ['Area/Database', 'Type/Connector'], 44),
  item('slowlib', ['Area/Database', 'Type/Library'], 6),
  item('slow', ['Area/Healthcare', 'Type/Connector'], 3),
  item('builtinComm', ['Area/Communication', 'Area/Built-in', 'Type/Library'], 80),
  item('multi', ['Area/Finance', 'Area/Healthcare', 'Type/Connector'], 20),
  item('unlisted', ['Area/Analytics', 'Type/Connector'], 99),
  item('noarea', ['Type/Connector'], 55),
  item('norate', ['Area/Messaging', 'Type/Connector'], null),
];
const names = (list) => list.map((i) => i.name);
golden.interleave.push({
  case: 'with popularity floor',
  floor: true,
  items,
  expected: names(interleave.interleaveByArea(items, { rateOf: (i) => i.rate })),
});
golden.interleave.push({
  case: 'no floor',
  floor: false,
  items,
  expected: names(interleave.interleaveByArea(items)),
});

const interleaveCase = (label, list, { floor = true, minRate, minLibraryRate } = {}) => {
  const options = floor ? { rateOf: (i) => i.rate, minRate, minLibraryRate } : {};
  golden.interleave.push({
    case: label,
    floor,
    ...(minRate === undefined ? {} : { minRate, minLibraryRate }),
    items: list,
    expected: names(interleave.interleaveByArea(list, options)),
  });
};
const connector = (name, area, rate) => item(name, [`Area/${area}`, 'Type/Connector'], rate);
const library = (name, area, rate) => item(name, [`Area/${area}`, 'Type/Library'], rate);
// The items below a floor come first, so they would lead the result if they took part.
interleaveCase('rates on and just below each default floor', [
  connector('belowConnectorFloor', 'CRM & Sales', 4.999),
  library('belowLibraryFloor', 'ERP & Business Operations', 24.999),
  library('onLibraryFloor', 'Database', 25),
  connector('onConnectorFloor', 'Messaging', 5),
]);
interleaveCase(
  'custom floors',
  [
    connector('belowConnectorFloor', 'CRM & Sales', 9.999),
    library('belowLibraryFloor', 'ERP & Business Operations', 7.999),
    library('onLibraryFloor', 'Database', 8),
    connector('onConnectorFloor', 'Messaging', 10),
  ],
  { minRate: 10, minLibraryRate: 8 }
);
interleaveCase('type order inside an Area', [
  item('other', ['Area/Database', 'Type/Other'], 90),
  library('library', 'Database', 80),
  item('trigger', ['Area/Database', 'Type/Trigger'], 70),
  connector('connector1', 'Database', 60),
  item('untyped', ['Area/Database'], 50),
  connector('connector2', 'Database', 40),
]);
interleaveCase('built-in packages', [
  item('builtinOnly', ['Area/Built-in', 'Type/Connector'], 90),
  item('builtinComm', ['Area/Communication', 'Area/Built-in', 'Type/Connector'], 80),
  item('builtinDb', ['Area/Built-in', 'Area/Database', 'Type/Connector'], 70),
  connector('comm', 'Communication', 60),
]);
interleaveCase('no items', []);

const miCase = (org, name) => ({
  org,
  name,
  expected: [...miMapping.getMIComponentIds(org, name)],
});
for (const key of Object.keys(miMapping.MI_MAPPING).sort()) {
  const [org, name] = key.split('/');
  golden.miComponents.push(miCase(org, name));
  golden.miComponents.push(miCase(org.toUpperCase(), name.toUpperCase()));
}
[
  ['ballerinax', 'github'],
  ['ballerina', 'io'],
  [miOnly.MI_ONLY_ORG, miOnly.MI_ONLY_CONNECTORS[0].id],
].forEach(([org, name]) => golden.miComponents.push(miCase(org, name)));

// ---- Write ------------------------------------------------------------------------------

const write = (rel, text) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log(`wrote ${rel}`);
};
write('scheduler/modules/enrich/tables.bal', bal);
write('scheduler/tests/resources/golden.json', JSON.stringify(golden, null, 2) + '\n');
console.log(
  `display names: ${Object.keys(DISPLAY_NAME_OVERRIDES).length}, capitalisation: ${
    Object.keys(CAPITALIZATION_DICTIONARY).length
  }, MI mapped: ${Object.keys(miMapping.MI_MAPPING).length}, MI only: ${
    miOnly.MI_ONLY_CONNECTORS.length
  }, hidden: ${utils.HIDDEN_PACKAGES.size}`
);
