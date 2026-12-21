// Copyright (c) 2026 WSO2 LLC. (http://www.wso2.com) All Rights Reserved.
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

// Parity tests: every case in tests/resources/golden.json is the output of the Store
// frontend's own function. Regenerate with `node tools/gen-tables.js`.

import integrator_store_scheduler.enrich;

import ballerina/io;
import ballerina/test;

const string GOLDEN_PATH = "tests/resources/golden.json";
const float TOLERANCE = 0.000000001;

function loadCases(string section) returns map<json>[]|error {
    json golden = check io:fileReadJson(GOLDEN_PATH);
    map<json> root = check golden.ensureType();
    json[] cases = check root[section].ensureType();
    map<json>[] result = [];
    foreach json item in cases {
        map<json> entry = check item.ensureType();
        result.push(entry);
    }
    return result;
}

function optionalString(json value) returns string? {
    return value is string ? value : ();
}

function optionalFloat(json value) returns float|error? {
    if value is () {
        return ();
    }
    float number = check value.cloneWithType();
    return number;
}

function optionalInt(json value) returns int|error? {
    if value is () {
        return ();
    }
    int number = check value.cloneWithType();
    return number;
}

@test:Config {}
function displayNameParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("displayName") {
        string name = check c["name"].ensureType();
        string? vendor = optionalString(c["vendor"]);
        string[] keywords = check c["keywords"].cloneWithType();
        string expected = check c["expected"].ensureType();
        string actual = enrich:getDisplayName(name, vendor, keywords);
        if actual != expected {
            failures.push(string `${name} (vendor ${vendor.toString()}): expected '${expected}', got '${actual}'`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function metadataParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("metadata") {
        string[] keywords = check c["keywords"].cloneWithType();
        map<json> expected = check c["expected"].ensureType();
        string[] expectedArea = check expected["area"].cloneWithType();
        string expectedVendor = check expected["vendor"].ensureType();
        string[] expectedTypes = check expected["type"].cloneWithType();
        enrich:ConnectorMetadata actual = enrich:parseConnectorMetadata(keywords);
        if actual.area != expectedArea || actual.vendor != expectedVendor || actual.types != expectedTypes {
            failures.push(string `${keywords.toString()}: got ${actual.toString()}`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function normalizeParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("normalize") {
        string text = check c["text"].ensureType();
        string expected = check c["expected"].ensureType();
        string actual = enrich:normalizeForSearch(text);
        if actual != expected {
            failures.push(string `'${text}': expected '${expected}', got '${actual}'`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function hiddenParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("hidden") {
        string name = check c["name"].ensureType();
        string? org = optionalString(c["org"]);
        boolean expected = check c["expected"].ensureType();
        boolean actual = enrich:isHiddenPackage(name, org);
        if actual != expected {
            failures.push(string `${org.toString()}/${name}: expected ${expected}, got ${actual}`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function popularityParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("popularity") {
        float? rate = check optionalFloat(c["rate"]);
        int? total = check optionalInt(c["total"]);
        float expected = check c["expected"].cloneWithType();
        float actual = enrich:computePopularityScore(rate, total);
        if (actual - expected).abs() > TOLERANCE {
            string input = string `rate ${rate.toString()}, total ${total.toString()}`;
            failures.push(string `${input}: expected ${expected}, got ${actual}`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function interleaveParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("interleave") {
        string caseName = check c["case"].ensureType();
        boolean applyFloor = check c["floor"].ensureType();
        json[] rawItems = check c["items"].ensureType();
        string[] names = [];
        enrich:InterleaveItem[] items = [];
        foreach json raw in rawItems {
            map<json> entry = check raw.ensureType();
            string name = check entry["name"].ensureType();
            string[] keywords = check entry["keywords"].cloneWithType();
            float? rate = check optionalFloat(entry["rate"]);
            names.push(name);
            items.push({keywords, rate});
        }
        string[] expected = check c["expected"].cloneWithType();
        float? minRate = check optionalFloat(c["minRate"]);
        float? minLibraryRate = check optionalFloat(c["minLibraryRate"]);
        int[] positions = minRate is float && minLibraryRate is float
            ? enrich:interleaveByArea(items, applyFloor, minRate, minLibraryRate)
            : enrich:interleaveByArea(items, applyFloor);
        string[] actual = from int position in positions
            select names[position];
        if actual != expected {
            failures.push(string `${caseName}: expected ${expected.toString()}, got ${actual.toString()}`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function miComponentsParity() returns error? {
    string[] failures = [];
    foreach map<json> c in check loadCases("miComponents") {
        string org = check c["org"].ensureType();
        string name = check c["name"].ensureType();
        string[] expected = check c["expected"].cloneWithType();
        string[] actual = enrich:getMiComponentIds(org, name);
        if actual != expected {
            failures.push(string `${org}/${name}: expected ${expected.toString()}, got ${actual.toString()}`);
        }
    }
    test:assertEquals(failures.length(), 0, failures.toString());
}

@test:Config {}
function profilesFollowMiMapping() {
    test:assertEquals(enrich:getProfiles("ballerinax", "kafka"), [enrich:INTEGRATOR, enrich:MI]);
    test:assertEquals(enrich:getProfiles("BallerinaX", "Kafka"), [enrich:INTEGRATOR, enrich:MI]);
    test:assertEquals(enrich:getProfiles("ballerinax", "github"), [enrich:INTEGRATOR]);
}

@test:Config {}
function miOnlyConnectorsHaveTheMiProfileOnly() {
    test:assertEquals(enrich:getProfiles(enrich:MI_ONLY_ORG, "esb-connector-pcml"), [enrich:MI]);
    test:assertEquals(enrich:getProfiles("WSO2-MI", "esb-connector-pcml"), [enrich:MI]);
    // A second component of a connector identifies it too.
    test:assertEquals(enrich:getProfiles(enrich:MI_ONLY_ORG, "esb-inbound-iso8583"), [enrich:MI]);
    // Not in the list: a different letter case, an unknown id, another org.
    test:assertEquals(enrich:getProfiles(enrich:MI_ONLY_ORG, "ESB-CONNECTOR-PCML"), [enrich:INTEGRATOR]);
    test:assertEquals(enrich:getProfiles(enrich:MI_ONLY_ORG, "unknown"), [enrich:INTEGRATOR]);
    test:assertEquals(enrich:getProfiles("ballerinax", "esb-connector-pcml"), [enrich:INTEGRATOR]);
}

@test:Config {}
function miComponentIdsAreReadOnly() {
    string[] hit = enrich:getMiComponentIds("ballerinax", "kafka");
    string[] miss = enrich:getMiComponentIds("ballerinax", "github");
    test:assertTrue(hit.length() > 0);
    test:assertTrue(<any>hit is readonly);
    test:assertEquals(miss, []);
    test:assertTrue(<any>miss is readonly);
}

@test:Config {}
function interleaveAppliesTheFloorByDefault() {
    enrich:InterleaveItem[] items = [
        {keywords: ["Area/Database"], rate: 1.0},
        {keywords: ["Area/Messaging"], rate: 100.0}
    ];
    test:assertEquals(enrich:interleaveByArea(items), [1, 0]);
    test:assertEquals(enrich:interleaveByArea(items, false), [0, 1]);
}

@test:Config {}
function optionalArgumentsCanBeLeftOut() {
    test:assertEquals(enrich:getDisplayName("github"), "GitHub");
    test:assertTrue(enrich:isHiddenPackage("choreo"));
    test:assertFalse(enrich:isHiddenPackage("azure_storage_service"));
    test:assertFalse(enrich:isHiddenPackage("azure_storage_service", ""));
}
