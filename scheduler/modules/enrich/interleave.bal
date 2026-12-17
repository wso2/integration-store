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

// Round-robin ordering of "Most Popular" across Areas, ported from the Store frontend
// (store/src/lib/priority-catalogue/area-interleave.js) so the default order matches.

# Orders packages for the default "Most Popular" view.
#
# 1. Each item goes to the first of its `Area/` keywords that is in `AREA_ORDER`.
# 2. With `applyFloor`, an item whose rate is below `minRate` (`minLibraryRate` for
# libraries) does not take part in the rounds.
# 3. Inside an Area: Connector, then Trigger, then Library, then everything else; input
# order is kept within each type.
# 4. Rounds: item 1 of every Area, then item 2 of every Area, and so on, with the Areas
# always visited in `AREA_ORDER`.
# 5. Items below the floor and items with no listed Area follow, in input order.
#
# + items - the packages, already in download-rate order
# + applyFloor - whether items below the popularity floor skip the rounds
# + minRate - the floor for packages that are not libraries
# + minLibraryRate - the floor for libraries
# + return - positions in `items`, in the interleaved order; every position appears once
public isolated function interleaveByArea(InterleaveItem[] items, boolean applyFloor = true,
        float minRate = MIN_RATE_PER_DAY, float minLibraryRate = MIN_LIBRARY_RATE_PER_DAY)
        returns int[] {
    map<AreaEntry[]> groups = {};
    int[] tail = [];

    foreach int index in 0 ..< items.length() {
        InterleaveItem item = items[index];
        string? area = findArea(item.keywords);
        int typeRank = getTypeRank(item.keywords);
        float floor = typeRank == LIBRARY_TYPE_RANK ? minLibraryRate : minRate;
        float rate = item.rate ?: 0.0;
        boolean belowFloor = applyFloor && !(rate >= floor);
        if area is () || belowFloor {
            tail.push(index);
            continue;
        }
        AreaEntry[]? members = groups[area];
        if members is () {
            groups[area] = [{index, typeRank}];
        } else {
            members.push({index, typeRank});
        }
    }

    foreach [string, AreaEntry[]] [area, members] in groups.entries() {
        groups[area] = from AreaEntry entry in members
            order by entry.typeRank ascending, entry.index ascending
            select entry;
    }

    string[] areas = from string area in AREA_ORDER
        where groups.hasKey(area)
        select area;
    int longest = int:max(0, ...from string area in areas
                select groups.get(area).length());

    int[] result = [];
    foreach int round in 0 ..< longest {
        foreach string area in areas {
            AreaEntry[] members = groups.get(area);
            if round < members.length() {
                result.push(members[round].index);
            }
        }
    }
    result.push(...tail);
    return result;
}

# The first usable Area of the keywords that is in `AREA_ORDER`. "Built-in" is not an Area,
# and "Communication" does not count on a built-in package.
#
# + keywords - the package keywords
# + return - the Area, or `()` when the package has none
isolated function findArea(string[] keywords) returns string? {
    string[] tags = getTagValues(keywords, AREA_PREFIX);
    boolean isBuiltIn = tags.indexOf(BUILT_IN_AREA) !is ();
    foreach string tag in tags {
        if tag == "" || tag == BUILT_IN_AREA || (tag == "Communication" && isBuiltIn) {
            continue;
        }
        string area = AREA_ALIASES[tag] ?: tag;
        if AREA_ORDER.indexOf(area) !is () {
            return area;
        }
    }
    return ();
}

# The best (lowest) type rank among the `Type/` keywords; `OTHER_TYPE_RANK` when none is known.
#
# + keywords - the package keywords
# + return - the type rank
isolated function getTypeRank(string[] keywords) returns int {
    int rank = OTHER_TYPE_RANK;
    foreach string tag in getTagValues(keywords, TYPE_PREFIX) {
        int? known = TYPE_ORDER[tag];
        if known is int && known < rank {
            rank = known;
        }
    }
    return rank;
}
