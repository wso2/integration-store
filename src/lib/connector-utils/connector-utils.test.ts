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

import {
  getDisplayName,
  parseConnectorMetadata,
  extractFilterOptions,
  filterConnectors,
  normalizeForSearch,
  formatPullCount,
  formatDate,
  getDaysSinceUpdate,
  formatDaysSince,
  markdownToPlainText,
  sortConnectors,
  pickOverviewUrl,
  getConnectorDocsUrlMap,
  HIDDEN_PACKAGES,
  isHiddenPackage,
  isStoreOrg,
  __resetSitemapCacheForTests,
} from './connector-utils';
import { BallerinaPackage } from '@/types/connector';

// Mock fetch and localStorage globally, used only by the getConnectorDocsUrlMap tests below.
const mockFetch = jest.fn();
global.fetch = mockFetch;

const sitemapStorageStore: Record<string, string> = {};
const sitemapStorageMock = {
  getItem: jest.fn((key: string) => sitemapStorageStore[key] ?? null),
  setItem: jest.fn((key: string, value: string) => {
    sitemapStorageStore[key] = value;
  }),
  removeItem: jest.fn((key: string) => {
    delete sitemapStorageStore[key];
  }),
  clear: jest.fn(() => {
    Object.keys(sitemapStorageStore).forEach((key) => delete sitemapStorageStore[key]);
  }),
};
Object.defineProperty(window, 'localStorage', {
  value: sitemapStorageMock,
  writable: true,
  configurable: true,
});
Object.defineProperty(global, 'localStorage', {
  value: sitemapStorageMock,
  writable: true,
  configurable: true,
});

// Helper to create mock packages
const createMockPackage = (overrides: Partial<BallerinaPackage> = {}): BallerinaPackage => ({
  name: 'test.connector',
  version: '1.0.0',
  URL: 'https://example.com',
  summary: 'A test connector',
  keywords: ['Area/Integration', 'Vendor/Test', 'Type/Connector'],
  icon: 'https://example.com/icon.png',
  createdDate: '2024-01-15T00:00:00Z',
  totalPullCount: 1000,
  ...overrides,
});

describe('connector-utils', () => {
  describe('getDisplayName', () => {
    it('should use capitalization dictionary for known brands', () => {
      expect(getDisplayName('openai')).toBe('OpenAI');
      expect(getDisplayName('github')).toBe('GitHub');
      expect(getDisplayName('aws')).toBe('AWS');
      expect(getDisplayName('graphql')).toBe('GraphQL');
    });

    it('should handle dot-separated names', () => {
      expect(getDisplayName('aws.s3')).toBe('AWS S3');
      expect(getDisplayName('github.connector')).toBe('GitHub Connector');
      expect(getDisplayName('salesforce.api')).toBe('Salesforce API');
    });

    it.each([
      ['aws.dynamodbstreams', 'AWS DynamoDB Streams'],
      ['covid19', 'COVID-19'],
      ['googleapis.oauth2', 'Google OAuth 2.0'],
      ['health.hl7v2', 'HL7 v2'],
      ['health.hl7v23', 'HL7 v2.3'],
      ['health.hl7v231', 'HL7 v2.3.1'],
      ['health.hl7v271', 'HL7 v2.7.1'],
      ['health.hl7v2commons', 'HL7 v2 Commons'],
      ['health.hl7v2.utils.v2tofhirr4', 'HL7 v2 Utils v2 to FHIR R4'],
      ['health.hl7v23.utils.v2tofhirr4', 'HL7 v2.3 Utils v2 to FHIR R4'],
      ['mcp', 'MCP'],
      ['oraclefusion.erp.integrations', 'Oracle Fusion ERP Integrations'],
      ['solace.jms', 'Solace JMS'],
    ])('should show %s as "%s" (QA issue 2640), whatever the vendor says', (name, expected) => {
      expect(getDisplayName(name)).toBe(expected);
      expect(getDisplayName(name, 'Oracle')).toBe(expected);
    });

    it('should capitalize first letter for unknown terms', () => {
      expect(getDisplayName('myconnector')).toBe('Myconnector');
      expect(getDisplayName('custom.service')).toBe('Custom Service');
    });

    it('should use vendor capitalization when provided', () => {
      expect(getDisplayName('twilio', 'Twilio')).toBe('Twilio');
      expect(getDisplayName('custom', 'CustomVendor')).toBe('CustomVendor');
    });

    it('should handle empty string', () => {
      expect(getDisplayName('')).toBe('');
    });
  });

  describe('parseConnectorMetadata', () => {
    it('should extract area, vendor, and type from keywords', () => {
      const keywords = ['Area/Finance', 'Vendor/Stripe', 'Type/Connector'];
      const result = parseConnectorMetadata(keywords);

      expect(result).toEqual({
        area: ['Finance'],
        vendor: 'Stripe',
        type: ['Connector'],
      });
    });

    it('should return "Other" for missing metadata', () => {
      const keywords = ['some-other-keyword'];
      const result = parseConnectorMetadata(keywords);

      expect(result).toEqual({
        area: ['Other'],
        vendor: 'Other',
        type: ['Other'],
      });
    });

    it('should handle empty keywords array', () => {
      const result = parseConnectorMetadata([]);

      expect(result).toEqual({
        area: ['Other'],
        vendor: 'Other',
        type: ['Other'],
      });
    });

    it('should handle partial metadata', () => {
      const keywords = ['Area/Communication'];
      const result = parseConnectorMetadata(keywords);

      expect(result).toEqual({
        area: ['Communication'],
        vendor: 'Other',
        type: ['Other'],
      });
    });

    it('should extract multiple area tags', () => {
      const keywords = ['Area/Database', 'Area/Communication', 'Type/Connector'];
      const result = parseConnectorMetadata(keywords);
      expect(result.area).toEqual(['Database', 'Communication']);
    });

    it('should drop the Built-in area tag', () => {
      expect(parseConnectorMetadata(['Area/Built-in', 'Area/Database']).area).toEqual(['Database']);
      expect(parseConnectorMetadata(['Area/Built-in', 'Type/Library']).area).toEqual(['Other']);
    });

    it('should keep the new standard library areas alongside Built-in', () => {
      expect(parseConnectorMetadata(['Area/Network & Protocols', 'Type/Library']).area).toEqual([
        'Network & Protocols',
      ]);
      expect(
        parseConnectorMetadata(['Area/Data Formats & Utilities', 'Area/Built-in']).area
      ).toEqual(['Data Formats & Utilities']);
      expect(parseConnectorMetadata(['Area/Built-in', 'Area/Communication']).area).toEqual([
        'Communication',
      ]);
    });

    it('should extract multiple type tags', () => {
      const keywords = ['Type/Connector', 'Type/Trigger', 'Area/Communication'];
      const result = parseConnectorMetadata(keywords);
      expect(result.type).toEqual(['Connector', 'Trigger']);
    });
  });

  describe('extractFilterOptions', () => {
    it('should extract unique filter options from connectors', () => {
      const connectors = [
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Stripe', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/PayPal', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Communication', 'Vendor/Twilio', 'Type/API'] }),
      ];

      const result = extractFilterOptions(connectors);

      expect(result.areas).toEqual(['Communication', 'Finance']);
      expect(result.vendors).toEqual(['PayPal', 'Stripe', 'Twilio']);
      expect(result.types).toEqual(['API', 'Connector']);
    });

    it('should handle empty connectors array', () => {
      const result = extractFilterOptions([]);

      expect(result).toEqual({
        areas: [],
        vendors: [],
        types: [],
      });
    });

    it('should sort options A to Z ignoring case, so lowercase names are not pushed to the end', () => {
      const connectors = [
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Stripe', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/dataflowkit', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Amazon', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/zeta', 'Type/Connector'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Microsoft', 'Type/Connector'] }),
      ];

      expect(extractFilterOptions(connectors).vendors).toEqual([
        'Amazon',
        'dataflowkit',
        'Microsoft',
        'Stripe',
        'zeta',
      ]);
    });

    it('should hide the "Other" fallback from vendor options', () => {
      const connectors = [
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Stripe'] }),
        createMockPackage({ keywords: ['Area/Finance', 'Vendor/Other'] }),
        createMockPackage({ keywords: ['Area/Finance'] }),
      ];

      expect(extractFilterOptions(connectors).vendors).toEqual(['Stripe']);
    });

    it('should sort filter options alphabetically', () => {
      const connectors = [
        createMockPackage({ keywords: ['Area/Zebra', 'Vendor/Alpha', 'Type/Beta'] }),
        createMockPackage({ keywords: ['Area/Alpha', 'Vendor/Zebra', 'Type/Alpha'] }),
      ];

      const result = extractFilterOptions(connectors);

      expect(result.areas).toEqual(['Alpha', 'Zebra']);
      expect(result.vendors).toEqual(['Alpha', 'Zebra']);
      expect(result.types).toEqual(['Alpha', 'Beta']);
    });
  });

  describe('normalizeForSearch', () => {
    it('lower-cases and turns . _ - into single spaces', () => {
      expect(normalizeForSearch('AWS.SNS')).toBe('aws sns');
      expect(normalizeForSearch('  aws__sns - topic ')).toBe('aws sns topic');
      expect(normalizeForSearch('Dynamics  365')).toBe('dynamics 365');
    });
  });

  describe('filterConnectors', () => {
    const connectors = [
      createMockPackage({
        name: 'stripe',
        summary: 'Payment processing',
        keywords: ['Area/Finance', 'Vendor/Stripe', 'Type/Connector'],
      }),
      createMockPackage({
        name: 'twilio',
        summary: 'SMS and voice',
        keywords: ['Area/Communication', 'Vendor/Twilio', 'Type/API'],
      }),
      createMockPackage({
        name: 'paypal',
        summary: 'Payment gateway',
        keywords: ['Area/Finance', 'Vendor/PayPal', 'Type/Connector'],
      }),
    ];

    it('should match a spaced query against a dotted package name', () => {
      const sns = createMockPackage({
        name: 'aws.sns',
        summary: 'Notifications',
        keywords: ['Area/Communication', 'Vendor/Amazon', 'Type/Connector', 'sns'],
      });
      const result = filterConnectors([...connectors, sns], {
        selectedAreas: [],
        selectedVendors: [],
        searchQuery: 'aws sns',
      });
      expect(result.map((c) => c.name)).toEqual(['aws.sns']);
    });

    it('should filter by area', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: ['Finance'],
        selectedVendors: [],
        searchQuery: '',
      });

      expect(result).toHaveLength(2);
      expect(result.map((c) => c.name)).toEqual(['stripe', 'paypal']);
    });

    it('should filter by vendor', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: [],
        selectedVendors: ['Twilio'],
        searchQuery: '',
      });

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('twilio');
    });

    it('should filter by search query', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: [],
        selectedVendors: [],
        searchQuery: 'payment',
      });

      expect(result).toHaveLength(2);
      expect(result.map((c) => c.name)).toEqual(['stripe', 'paypal']);
    });

    it('should combine multiple filters', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: ['Finance'],
        selectedVendors: ['Stripe'],
        searchQuery: '',
      });

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('stripe');
    });

    it('should return all connectors when no filters applied', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: [],
        selectedVendors: [],
        searchQuery: '',
      });

      expect(result).toHaveLength(3);
    });

    it('should handle case-insensitive search', () => {
      const result = filterConnectors(connectors, {
        selectedAreas: [],
        selectedVendors: [],
        searchQuery: 'PAYMENT',
      });

      expect(result).toHaveLength(2);
    });
  });

  describe('formatPullCount', () => {
    it('should format millions', () => {
      expect(formatPullCount(1000000)).toBe('1.0M');
      expect(formatPullCount(1500000)).toBe('1.5M');
      expect(formatPullCount(10000000)).toBe('10.0M');
    });

    it('should format thousands', () => {
      expect(formatPullCount(1000)).toBe('1.0K');
      expect(formatPullCount(1500)).toBe('1.5K');
      expect(formatPullCount(999999)).toBe('1.0M');
      expect(formatPullCount(999949)).toBe('999.9K');
    });

    it('should return raw number for small counts', () => {
      expect(formatPullCount(0)).toBe('0');
      expect(formatPullCount(1)).toBe('1');
      expect(formatPullCount(999)).toBe('999');
    });
  });

  describe('formatDate', () => {
    it('should format date in US format', () => {
      const result = formatDate('2024-01-15T00:00:00Z');
      expect(result).toBe('Jan 15, 2024');
    });

    it('should handle different date formats', () => {
      const result = formatDate('2023-12-25');
      expect(result).toBe('Dec 25, 2023');
    });
  });

  describe('getDaysSinceUpdate', () => {
    it('should return 0 for today', () => {
      const today = new Date().toISOString();
      expect(getDaysSinceUpdate(today)).toBe(0);
    });

    it('should calculate days correctly', () => {
      const daysAgo = new Date();
      daysAgo.setDate(daysAgo.getDate() - 5);
      expect(getDaysSinceUpdate(daysAgo.toISOString())).toBe(5);
    });
  });

  describe('markdownToPlainText', () => {
    it('keeps link labels and drops code and emphasis markers', () => {
      expect(
        markdownToPlainText(
          '[Gmail](https://www.google.com/gmail/) is **an** email `map<json>` tool.'
        )
      ).toBe('Gmail is an email map<json> tool.');
    });

    it('returns plain text unchanged', () => {
      expect(markdownToPlainText('Plain summary.')).toBe('Plain summary.');
    });

    it('removes HTML tags like the link in the amp summary', () => {
      expect(
        markdownToPlainText(
          'Sends events to <a target="_blank" href="https://example.com/amp">the AMP service</a> over HTTP.'
        )
      ).toBe('Sends events to the AMP service over HTTP.');
    });

    it('removes opening, closing and self-closing tags with or without attributes', () => {
      expect(
        markdownToPlainText('One<br>two<br/>three <b>bold</b> <img src="x.png" /> <i>it</i>')
      ).toBe('One two three bold it');
      expect(markdownToPlainText('<p class="x">Para</p><ul><li>Item</li></ul>')).toBe('Para Item');
    });

    it('keeps angle brackets that are real text, like map<json> in the toml summary', () => {
      expect(
        markdownToPlainText('Converts a TOML file to `map<json>` and back, e.g. map<json> or <T>.')
      ).toBe('Converts a TOML file to map<json> and back, e.g. map<json> or <T>.');
    });
  });

  describe('formatDaysSince', () => {
    it('should return "Today" for today', () => {
      const today = new Date().toISOString();
      expect(formatDaysSince(today)).toBe('Today');
    });

    it('should return "Today" for a date slightly in the future', () => {
      const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      expect(formatDaysSince(future.toISOString())).toBe('Today');
    });

    it('uses singular "1 week ago" for 7 to 13 days', () => {
      for (const days of [7, 13]) {
        const date = new Date();
        date.setDate(date.getDate() - days);
        expect(formatDaysSince(date.toISOString())).toBe('1 week ago');
      }
    });

    it('uses "2 weeks ago" from 14 days and "4 weeks ago" at 29 days', () => {
      for (const [days, label] of [
        [14, '2 weeks ago'],
        [29, '4 weeks ago'],
      ] as const) {
        const date = new Date();
        date.setDate(date.getDate() - days);
        expect(formatDaysSince(date.toISOString())).toBe(label);
      }
    });

    it('switches to "1 month ago" at 30 days and "1 year ago" at 365 days', () => {
      for (const [days, label] of [
        [30, '1 month ago'],
        [59, '1 month ago'],
        [60, '2 months ago'],
        [365, '1 year ago'],
        [730, '2 years ago'],
      ] as const) {
        const date = new Date();
        date.setDate(date.getDate() - days);
        expect(formatDaysSince(date.toISOString())).toBe(label);
      }
    });

    it('should return "Yesterday" for 1 day ago', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      expect(formatDaysSince(yesterday.toISOString())).toBe('Yesterday');
    });

    it('should return days for less than a week', () => {
      const daysAgo = new Date();
      daysAgo.setDate(daysAgo.getDate() - 5);
      expect(formatDaysSince(daysAgo.toISOString())).toBe('5 days ago');
    });

    it('should return weeks for less than a month', () => {
      const weeksAgo = new Date();
      weeksAgo.setDate(weeksAgo.getDate() - 14);
      expect(formatDaysSince(weeksAgo.toISOString())).toBe('2 weeks ago');
    });

    it('should return months for less than a year', () => {
      const monthsAgo = new Date();
      monthsAgo.setDate(monthsAgo.getDate() - 60);
      expect(formatDaysSince(monthsAgo.toISOString())).toBe('2 months ago');
    });

    it('should return years for more than a year', () => {
      const yearsAgo = new Date();
      yearsAgo.setDate(yearsAgo.getDate() - 400);
      expect(formatDaysSince(yearsAgo.toISOString())).toBe('1 year ago');
    });
  });

  describe('sortConnectors', () => {
    const connectors = [
      createMockPackage({
        name: 'beta',
        totalPullCount: 500,
        createdDate: '2024-01-15T00:00:00Z',
        keywords: ['Area/Test', 'Vendor/Other', 'Type/Connector'],
      }),
      createMockPackage({
        name: 'alpha',
        totalPullCount: 1000,
        createdDate: '2024-02-15T00:00:00Z',
        keywords: ['Area/Test', 'Vendor/Other', 'Type/Connector'],
      }),
      createMockPackage({
        name: 'gamma',
        totalPullCount: 750,
        createdDate: '2024-01-01T00:00:00Z',
        keywords: ['Area/Test', 'Vendor/Other', 'Type/Connector'],
      }),
    ];

    it('should sort by name ascending', () => {
      const result = sortConnectors(connectors, 'name-asc');
      expect(result.map((c) => c.name)).toEqual(['alpha', 'beta', 'gamma']);
    });

    it('should sort by name descending', () => {
      const result = sortConnectors(connectors, 'name-desc');
      expect(result.map((c) => c.name)).toEqual(['gamma', 'beta', 'alpha']);
    });

    it('should sort by pull count descending', () => {
      const result = sortConnectors(connectors, 'pullCount-desc');
      expect(result.map((c) => c.totalPullCount)).toEqual([1000, 750, 500]);
    });

    it('should sort by pull count ascending', () => {
      const result = sortConnectors(connectors, 'pullCount-asc');
      expect(result.map((c) => c.totalPullCount)).toEqual([500, 750, 1000]);
    });

    it('should sort by date descending (newest first)', () => {
      const result = sortConnectors(connectors, 'date-desc');
      expect(result.map((c) => c.name)).toEqual(['alpha', 'beta', 'gamma']);
    });

    it('should sort by date ascending (oldest first)', () => {
      const result = sortConnectors(connectors, 'date-asc');
      expect(result.map((c) => c.name)).toEqual(['gamma', 'beta', 'alpha']);
    });

    it('should not mutate the original array', () => {
      const original = [...connectors];
      sortConnectors(connectors, 'name-asc');
      expect(connectors).toEqual(original);
    });

    it('should handle connectors with undefined pullCount', () => {
      const connectorsWithUndefined = [
        createMockPackage({ name: 'a', totalPullCount: undefined }),
        createMockPackage({ name: 'b', totalPullCount: 100 }),
      ];

      const result = sortConnectors(connectorsWithUndefined, 'pullCount-desc');
      expect(result.map((c) => c.totalPullCount)).toEqual([100, undefined]);
    });
  });

  describe('pickOverviewUrl', () => {
    it('picks the connector-named page when only standard sub-pages sit beside it', () => {
      const base = 'https://example.com/catalog/crm-sales/hubspot.crm.owners';
      expect(
        pickOverviewUrl(
          [
            `${base}/actions`,
            `${base}/example`,
            `${base}/hubspot-crm-owners`,
            `${base}/setup-guide`,
          ],
          'hubspot.crm.owners'
        )
      ).toBe(`${base}/hubspot-crm-owners`);
    });

    it('should return the lone URL when only one page exists', () => {
      expect(
        pickOverviewUrl(['https://example.com/catalog/built-in/http/action-reference'], 'http')
      ).toBe('https://example.com/catalog/built-in/http/action-reference');
    });

    it('should prefer a slug containing "overview" when present', () => {
      const urls = [
        'https://example.com/catalog/built-in/http/action-reference',
        'https://example.com/catalog/built-in/http/overview',
        'https://example.com/catalog/built-in/http/trigger-reference',
      ];
      expect(pickOverviewUrl(urls, 'http')).toBe(
        'https://example.com/catalog/built-in/http/overview'
      );
    });

    it('should fall back to the bare package-root URL when no "overview" slug exists (see #2554)', () => {
      // graphql/grpc/mqtt and other Ballerina standard-library "Built-in" modules
      // publish their overview content at the bare package-root URL itself.
      const urls = [
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql',
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/action-reference',
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/example',
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/trigger-reference',
      ];
      expect(pickOverviewUrl(urls, 'graphql')).toBe(
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql'
      );
    });

    it('should return undefined when there are multiple pages and none is the overview', () => {
      const urls = [
        'https://example.com/catalog/built-in/foo/action-reference',
        'https://example.com/catalog/built-in/foo/example',
      ];
      expect(pickOverviewUrl(urls, 'foo')).toBeUndefined();
    });
  });

  describe('getConnectorDocsUrlMap', () => {
    beforeEach(() => {
      mockFetch.mockReset();
      Object.keys(sitemapStorageStore).forEach((key) => delete sitemapStorageStore[key]);
      __resetSitemapCacheForTests();
      window.configs = undefined;
    });

    afterAll(() => {
      window.configs = undefined;
    });

    it('should discover a bare package-root overview page for a Built-in module (see #2554)', async () => {
      const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
        <urlset>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql</loc></url>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/action-reference</loc></url>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/example</loc></url>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql/trigger-reference</loc></url>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/http/action-reference</loc></url>
          <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/built-in/http/overview</loc></url>
        </urlset>`;
      mockFetch.mockResolvedValue({ ok: true, text: () => Promise.resolve(sitemapXml) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('graphql')).toBe(
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/graphql'
      );
      expect(docsUrlMap.get('http')).toBe(
        'https://wso2.com/integration-platform/docs/connectors/catalog/built-in/http/overview'
      );
    });

    it('keeps the full path for a versioned docs folder such as twilio/4.0.x/overview', async () => {
      const sitemapXml = `<urlset>
        <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/communication/twilio/4.0.x/actions</loc></url>
        <url><loc>https://wso2.com/integration-platform/docs/connectors/catalog/communication/twilio/4.0.x/overview</loc></url>
      </urlset>`;
      mockFetch.mockResolvedValue({ ok: true, text: () => Promise.resolve(sitemapXml) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(
        'https://wso2.com/integration-platform/docs/connectors/catalog/communication/twilio/4.0.x/overview'
      );
    });

    const guideSitemapUrl = 'https://choreolabs.com/documentation/integration/5.0.0/sitemap.xml';
    const legacySitemapUrl =
      'https://choreolabs.com/integration-platform/docs/connectors/sitemap.xml';
    const guide = 'https://choreolabs.com/documentation/integration/5.0.0/connectors/catalog';
    const legacy = 'https://wso2.com/integration-platform/docs/connectors/catalog';
    const guideSitemap = `<urlset>
      <url><loc>${guide}/storage-file/alfresco/actions/</loc></url>
      <url><loc>${guide}/storage-file/alfresco/connector-overview/</loc></url>
      <url><loc>${guide}/storage-file/alfresco/setup-guide/</loc></url>
      <url><loc>${guide}/storage-file/aws.s3/overview/</loc></url>
    </urlset>`;
    const legacySitemap = `<urlset>
      <url><loc>${legacy}/storage-file/aws.s3/overview</loc></url>
      <url><loc>${legacy}/communication/twilio/overview</loc></url>
    </urlset>`;
    const ok = (xml: string) => () =>
      Promise.resolve({ ok: true, text: () => Promise.resolve(xml) });
    const missing = () => Promise.resolve({ ok: false, text: () => Promise.resolve('') });
    const blocked = () => Promise.reject(new TypeError('Failed to fetch'));
    // Answers each sitemap address from `routes`; any other address is a 404.
    const routeFetch = (routes: Record<string, () => Promise<unknown>>) =>
      mockFetch.mockImplementation((url: string) => (routes[url] ?? missing)());

    it('links to the 5.0.0 documentation guide and prefers it over the previous docs site', async () => {
      routeFetch({ [guideSitemapUrl]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('alfresco')).toBe(`${guide}/storage-file/alfresco/connector-overview/`);
      expect(docsUrlMap.get('aws.s3')).toBe(`${guide}/storage-file/aws.s3/overview/`);
    });

    it('keeps the previous docs site for a connector the guide does not list yet', async () => {
      routeFetch({ [guideSitemapUrl]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(`${legacy}/communication/twilio/overview`);
    });

    it('caches the merged map once the guide sitemap has loaded', async () => {
      routeFetch({ [guideSitemapUrl]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

      await getConnectorDocsUrlMap();

      expect(sitemapStorageMock.setItem).toHaveBeenCalledTimes(1);
      expect(sitemapStorageMock.setItem).toHaveBeenCalledWith(
        'connector_docs_sitemap_v5',
        expect.stringContaining('alfresco')
      );
    });

    it('reads the guide sitemap from window.configs.docsGuideSitemapUrl when it is set', async () => {
      const configured = 'https://docs.example.com/integration/6.0.0/sitemap.xml';
      window.configs = { docsGuideSitemapUrl: configured };
      routeFetch({ [configured]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(mockFetch).toHaveBeenCalledWith(configured);
      expect(mockFetch).not.toHaveBeenCalledWith(guideSitemapUrl);
      expect(docsUrlMap.get('alfresco')).toBe(`${guide}/storage-file/alfresco/connector-overview/`);
    });

    it.each(['not a url', 'javascript:alert(1)', 42])(
      'ignores a configured sitemap that is not an http(s) URL (%p), with a warning',
      async (value) => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        window.configs = { docsGuideSitemapUrl: value as unknown as string };
        routeFetch({ [guideSitemapUrl]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

        const docsUrlMap = await getConnectorDocsUrlMap();

        expect(mockFetch).toHaveBeenCalledWith(guideSitemapUrl);
        expect(docsUrlMap.get('alfresco')).toBe(
          `${guide}/storage-file/alfresco/connector-overview/`
        );
        expect(warn).toHaveBeenCalledTimes(1);
        warn.mockRestore();
      }
    );

    it('reuses a fresh cached map built from the same guide sitemap', async () => {
      // The project's jest config resets mock implementations before every test.
      sitemapStorageMock.getItem.mockImplementation(
        (key: string) => sitemapStorageStore[key] ?? null
      );
      sitemapStorageStore['connector_docs_sitemap_v5'] = JSON.stringify({
        entries: [['cached', 'https://docs.example.com/cached']],
        timestamp: Date.now(),
        source: guideSitemapUrl,
      });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(mockFetch).not.toHaveBeenCalled();
      expect(docsUrlMap.get('cached')).toBe('https://docs.example.com/cached');
    });

    it('ignores a cached map that was built from a different guide sitemap', async () => {
      // The project's jest config resets mock implementations before every test.
      sitemapStorageMock.getItem.mockImplementation(
        (key: string) => sitemapStorageStore[key] ?? null
      );
      sitemapStorageStore['connector_docs_sitemap_v5'] = JSON.stringify({
        entries: [['stale', 'https://docs.example.com/stale']],
        timestamp: Date.now(),
        source: 'https://docs.example.com/integration/4.0.0/sitemap.xml',
      });
      routeFetch({ [guideSitemapUrl]: ok(guideSitemap), [legacySitemapUrl]: ok(legacySitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.has('stale')).toBe(false);
      expect(docsUrlMap.get('alfresco')).toBe(`${guide}/storage-file/alfresco/connector-overview/`);
    });

    it('uses the previous docs site alone, without caching, when the guide sitemap is blocked', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      routeFetch({ [guideSitemapUrl]: blocked, [legacySitemapUrl]: ok(legacySitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(`${legacy}/communication/twilio/overview`);
      expect(docsUrlMap.has('alfresco')).toBe(false);
      expect(sitemapStorageMock.setItem).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it('uses the guide alone when the previous docs site is unavailable', async () => {
      routeFetch({ [guideSitemapUrl]: ok(guideSitemap) });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('alfresco')).toBe(`${guide}/storage-file/alfresco/connector-overview/`);
      expect(docsUrlMap.has('twilio')).toBe(false);
      // A guide-only map must not be cached: it would hide the previous site's connectors for
      // the whole cache lifetime even after that site recovers.
      expect(sitemapStorageMock.setItem).not.toHaveBeenCalled();
    });

    it('reads a sitemap served over http, with http catalog URLs', async () => {
      const httpSitemapUrl = 'http://localhost:4000/integration/sitemap.xml';
      const httpGuide = 'http://localhost:4000/integration/connectors/catalog';
      window.configs = { docsGuideSitemapUrl: httpSitemapUrl };
      routeFetch({
        [httpSitemapUrl]: ok(
          `<urlset><url><loc>${httpGuide}/storage-file/alfresco/connector-overview/</loc></url></urlset>`
        ),
      });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('alfresco')).toBe(
        `${httpGuide}/storage-file/alfresco/connector-overview/`
      );
    });

    it('tries the other previous-site locations when a request is blocked, as a CORS failure is', async () => {
      routeFetch({
        [guideSitemapUrl]: ok(guideSitemap),
        [legacySitemapUrl]: blocked,
        'https://wso2.com/integration-platform/docs/connectors/sitemap.xml': ok(legacySitemap),
      });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(`${legacy}/communication/twilio/overview`);
    });

    it('falls back to the docs-root sitemap of the previous site when the /connectors ones are missing', async () => {
      routeFetch({
        [guideSitemapUrl]: ok(guideSitemap),
        'https://wso2.com/integration-platform/docs/sitemap.xml': ok(legacySitemap),
      });

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(`${legacy}/communication/twilio/overview`);
    });

    it('skips a 200 answer that lists no catalog URLs', async () => {
      routeFetch({
        [guideSitemapUrl]: ok('<html><body>Not a sitemap</body></html>'),
        [legacySitemapUrl]: ok(legacySitemap),
      });
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.get('twilio')).toBe(`${legacy}/communication/twilio/overview`);
      warn.mockRestore();
    });

    it('returns an empty map, without caching it, and warns when no sitemap is available', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockFetch.mockImplementation(missing);

      const docsUrlMap = await getConnectorDocsUrlMap();

      expect(docsUrlMap.size).toBe(0);
      expect(sitemapStorageMock.setItem).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });
  });

  describe('isStoreOrg', () => {
    it('accepts only the ballerina and ballerinax orgs', () => {
      expect(isStoreOrg('ballerina')).toBe(true);
      expect(isStoreOrg('ballerinax')).toBe(true);
      expect(isStoreOrg('ldclakmal')).toBe(false);
      expect(isStoreOrg('')).toBe(false);
      expect(isStoreOrg(undefined)).toBe(false);
    });
  });

  describe('isHiddenPackage', () => {
    it('hides a bare-name entry under every org, and with no org at all', () => {
      HIDDEN_PACKAGES.add('bare-hidden');
      try {
        expect(isHiddenPackage({ name: 'bare-hidden' })).toBe(true);
        expect(isHiddenPackage({ name: 'bare-hidden', organization: 'ballerina' })).toBe(true);
        expect(isHiddenPackage({ name: 'bare-hidden', organization: 'ballerinax' })).toBe(true);
      } finally {
        HIDDEN_PACKAGES.delete('bare-hidden');
      }
    });

    it('hides only the matching org for an "org/name" entry', () => {
      HIDDEN_PACKAGES.add('ballerina/dual-org');
      try {
        expect(isHiddenPackage({ name: 'dual-org', organization: 'ballerina' })).toBe(true);
        expect(isHiddenPackage({ name: 'dual-org', organization: 'ballerinax' })).toBe(false);
        // Without an org an "org/name" entry cannot match
        expect(isHiddenPackage({ name: 'dual-org' })).toBe(false);
      } finally {
        HIDDEN_PACKAGES.delete('ballerina/dual-org');
      }
    });

    it('ignores letter case, since Central resolves package names without it', () => {
      expect(isHiddenPackage({ name: 'SQL', organization: 'ballerina' })).toBe(true);
      expect(isHiddenPackage({ name: 'Sql' })).toBe(true);
      expect(isHiddenPackage({ name: 'JAEGER', organization: 'ballerinax' })).toBe(true);
      // The list has a mixed-case entry; its lower-case spelling is the same package
      expect(isHiddenPackage({ name: 'financial.iso20022ToSwiftmt' })).toBe(true);
      expect(isHiddenPackage({ name: 'financial.iso20022toswiftmt' })).toBe(true);
    });

    it('ignores letter case for an "org/name" entry too', () => {
      HIDDEN_PACKAGES.add('ballerina/dual-org');
      try {
        expect(isHiddenPackage({ name: 'Dual-Org', organization: 'ballerina' })).toBe(true);
        expect(isHiddenPackage({ name: 'Dual-Org', organization: 'ballerinax' })).toBe(false);
      } finally {
        HIDDEN_PACKAGES.delete('ballerina/dual-org');
      }
    });

    it('does not hide packages that are not listed', () => {
      expect(isHiddenPackage({ name: 'not-in-the-list', organization: 'ballerinax' })).toBe(false);
      expect(isHiddenPackage({ name: 'not-in-the-list' })).toBe(false);
    });

    it('loads the shipped list from hidden-packages.json', () => {
      expect(HIDDEN_PACKAGES.size).toBe(113);
      expect(HIDDEN_PACKAGES.has('ellucian.student')).toBe(true);
      expect(HIDDEN_PACKAGES.has('ellucian.studentcharges')).toBe(true);
      expect(HIDDEN_PACKAGES.has('sql')).toBe(true);
      expect(HIDDEN_PACKAGES.has('workflow')).toBe(false);
      expect(HIDDEN_PACKAGES.has('jaeger')).toBe(true);
      expect(HIDDEN_PACKAGES.has('scan')).toBe(true);
    });
  });
});
