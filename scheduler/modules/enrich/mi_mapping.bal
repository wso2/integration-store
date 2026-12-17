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

// MI profile of a package, ported from the Store frontend
// (store/src/lib/mi-connector/mi-mapping.ts and store/src/lib/mi-connector/profile-search.ts).

# Runtime a connector can be used with.
public enum Profile {
    INTEGRATOR,
    MI
}

# The MI component ids mapped to a Ballerina package, in display order. The first id is the
# component selected by default. Letter case of org and name is ignored.
#
# + org - the package org
# + name - the package name
# + return - the component ids, read-only; empty when the package has no MI profile
public isolated function getMiComponentIds(string org, string name) returns readonly & string[] {
    return MI_MAPPING[(org + "/" + name).toLowerAscii()] ?: [];
}

# Profiles of a connector. An MI-only connector (org `MI_ONLY_ORG`, listed in
# `MI_ONLY_CONNECTORS`) has the MI profile only. Every other package has the Integrator
# profile, plus MI when it has MI components. The org is matched ignoring letter case; the
# component id of an MI-only connector is matched exactly.
#
# + org - the package org
# + name - the package name, or a component id of an MI-only connector
# + return - the profiles
public isolated function profilesOf(string org, string name) returns Profile[] {
    if isMiOnlyConnector(org, name) {
        return [MI];
    }
    return getMiComponentIds(org, name).length() > 0 ? [INTEGRATOR, MI] : [INTEGRATOR];
}

isolated function isMiOnlyConnector(string org, string name) returns boolean {
    return org.toLowerAscii() == MI_ONLY_ORG
            && MI_ONLY_CONNECTORS.some(connector => connector.componentIds.indexOf(name) !is ());
}
