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
# + return - the component ids; empty when the package has no MI profile
public isolated function getMiComponentIds(string org, string name) returns string[] {
    return MI_MAPPING[(org + "/" + name).toLowerAscii()] ?: [];
}

# Profiles of a Ballerina package: always Integrator, plus MI when it has MI components.
# MI-only connectors (`MI_ONLY_CONNECTORS`) have the MI profile only.
#
# + org - the package org
# + name - the package name
# + return - the profiles
public isolated function profilesOf(string org, string name) returns Profile[] {
    return getMiComponentIds(org, name).length() > 0 ? [INTEGRATOR, MI] : [INTEGRATOR];
}
