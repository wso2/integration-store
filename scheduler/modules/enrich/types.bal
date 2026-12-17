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
