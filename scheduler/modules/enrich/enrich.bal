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

// enrich: pure enrichment functions, ported from the Store frontend so results match
// (store/src/lib/connector-utils/connector-utils.ts and store/src/lib/priority-catalogue/popularity-score.js).
// Parity is checked against golden.json, generated from the frontend by tools/gen-tables.js.
// No function here reads the clock: time is always passed in.

import ballerina/lang.regexp;

# Value used when a package has no Area, Vendor or Type keyword.
public const string METADATA_FALLBACK = "Other";

# Metadata read from a package's keywords.
#
# + area - the Area tags, without "Built-in"; `["Other"]` when there are none
# + vendor - the first Vendor tag; "Other" when there is none
# + types - the Type tags; `["Other"]` when there are none
public type ConnectorMetadata record {|
    string[] area;
    string vendor;
    string[] types;
|};

# Lower-cases the text and turns the separators of package names (`.`, `_`, `-`) into single
# spaces, so "aws sns" matches the package `aws.sns`. Apply it to both query and searched text.
#
# + text - the text to normalise
# + return - the normalised text
public isolated function normalizeForSearch(string text) returns string {
    string separated = regexp:replaceAll(re `[._-]+`, text.toLowerAscii(), " ");
    string collapsed = regexp:replaceAll(re `\s+`, separated, " ");
    return collapsed.trim();
}

# Reads Area, Vendor and Type from keywords of the form `Area/x`, `Vendor/x`, `Type/x`.
# The "Built-in" area is dropped; anything missing falls back to "Other".
#
# + keywords - the package keywords
# + return - the parsed metadata
public isolated function parseConnectorMetadata(string[] keywords) returns ConnectorMetadata {
    string[] areas = [];
    string[] types = [];
    string? vendorTag = ();
    foreach string keyword in keywords {
        if keyword.startsWith("Area/") {
            string area = keyword.substring(5);
            if area != "Built-in" {
                areas.push(area);
            }
        } else if keyword.startsWith("Vendor/") {
            if vendorTag is () {
                vendorTag = keyword.substring(7);
            }
        } else if keyword.startsWith("Type/") {
            types.push(keyword.substring(5));
        }
    }
    string vendor = METADATA_FALLBACK;
    if vendorTag is string && vendorTag != "" {
        vendor = vendorTag;
    }
    return {
        area: areas.length() > 0 ? areas : [METADATA_FALLBACK],
        vendor,
        types: types.length() > 0 ? types : [METADATA_FALLBACK]
    };
}

# The card title of a package. Order: full-name override, `Name/` keyword, per-word
# capitalisation (a word that matches the vendor takes the vendor's spelling), then plain
# capitalisation of each dot-separated part.
#
# + packageName - the package name without its org
# + vendor - the package vendor, if known
# + keywords - the package keywords
# + return - the display name
public isolated function getDisplayName(string packageName, string? vendor = (), string[] keywords = [])
        returns string {
    string? overridden = DISPLAY_NAME_OVERRIDES[packageName];
    if overridden is string && overridden != "" {
        return overridden;
    }
    foreach string keyword in keywords {
        if keyword.startsWith("Name/") {
            string extracted = keyword.substring(5).trim();
            if extracted != "" {
                return extracted;
            }
            break;
        }
    }
    string[] words = [];
    int index = 0;
    foreach string part in regexp:split(re `\.`, packageName) {
        string lowerPart = part.toLowerAscii();
        string? known = CAPITALIZATION_DICTIONARY[lowerPart];
        if known is string && known != "" {
            words.push(known);
        } else if index == 0 && vendor is string && vendor != ""
                && vendor.toLowerAscii() != METADATA_FALLBACK.toLowerAscii()
                && matchesVendor(lowerPart, vendor) {
            words.push(vendor);
        } else {
            words.push(capitalizeFirst(part));
        }
        index += 1;
    }
    return string:'join(" ", ...words);
}

isolated function matchesVendor(string lowerPart, string vendor) returns boolean {
    string lowerVendor = vendor.toLowerAscii();
    return lowerPart == lowerVendor || lowerVendor.includes(lowerPart) || lowerPart.includes(lowerVendor);
}

isolated function capitalizeFirst(string part) returns string {
    if part.length() == 0 {
        return part;
    }
    return part.substring(0, 1).toUpperAscii() + part.substring(1);
}

# True if the package is hidden, by bare name or by "org/name". Letter case is ignored.
#
# + name - the package name
# + org - the package org; without it only bare-name entries can match
# + return - whether the package is hidden
public isolated function isHiddenPackage(string name, string? org = ()) returns boolean {
    string lowerName = name.toLowerAscii();
    if HIDDEN_PACKAGES_LOWER.hasKey(lowerName) {
        return true;
    }
    if org is string && org != "" {
        return HIDDEN_PACKAGES_LOWER.hasKey(org.toLowerAscii() + "/" + lowerName);
    }
    return false;
}

# "Most Popular" score: a blend of the download rate and the lifetime downloads, each
# log-transformed. A missing or non-positive value counts as zero.
#
# + ratePerDay - downloads per day of the latest mature version, if ranked
# + totalPullCount - lifetime downloads of the package
# + return - the score; higher ranks first
public isolated function popularityScore(float? ratePerDay, float? totalPullCount) returns float {
    float rate = ratePerDay is float && ratePerDay > 0.0 ? ratePerDay : 0.0;
    float total = totalPullCount is float && totalPullCount > 0.0 ? totalPullCount : 0.0;
    return RATE_WEIGHT * (rate + 1.0).log10() + TOTAL_WEIGHT * (total + 1.0).log10();
}
