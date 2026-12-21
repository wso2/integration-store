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

# Runtime a connector can be used with.
public enum Profile {
    # Ballerina connectors, used from the Integrator.
    INTEGRATOR,
    # MI connectors and components.
    MI
}

# A connector of the MI profile that has no Ballerina package.
#
# + id - the id of the first component, used in the connector's URL
# + name - the display name
# + summary - the card description
# + componentIds - all MI component ids, in display order
public type MiOnlyConnector record {|
    string id;
    string name;
    string summary;
    string[] componentIds;
|};

# A package as the Area interleave sees it.
#
# + keywords - the package keywords
# + rate - downloads per day; no rate counts as zero
public type InterleaveItem record {|
    string[] keywords;
    float? rate = ();
|};

# An item placed in an Area during the interleave.
#
# + index - the position of the item in the input
# + typeRank - the rank of its package type inside the Area
type AreaEntry record {|
    int index;
    int typeRank;
|};
