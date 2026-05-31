import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-uk-carbon-intensity";
const VERSION = "0.1.0";
const SUBJECT_KIND = "uk.carbon.intensity";
const DEFAULT_API_URL = "https://api.carbonintensity.org.uk/intensity";
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

interface Config {
  apiUrl: string;
  from?: string;
  to?: string;
  query?: string;
  index?: string;
  limit: number;
}

interface CarbonIntensityResponse {
  data?: RawCarbonIntensityInterval[];
}

interface RawCarbonIntensityInterval {
  from?: string;
  to?: string;
  intensity?: {
    forecast?: number | null;
    actual?: number | null;
    index?: string | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface CarbonIntensityInterval {
  from: string;
  to: string;
  forecast?: number | null;
  actual?: number | null;
  index: string;
  raw: RawCarbonIntensityInterval;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: optionalEnv("UK_CARBON_INTENSITY_API_URL") ?? DEFAULT_API_URL,
    from: optionalEnv("UK_CARBON_INTENSITY_FROM"),
    to: optionalEnv("UK_CARBON_INTENSITY_TO"),
    query: optionalEnv("UK_CARBON_INTENSITY_QUERY"),
    index: optionalEnv("UK_CARBON_INTENSITY_INDEX"),
    limit: readPositiveInt(optionalEnv("UK_CARBON_INTENSITY_LIMIT"), DEFAULT_LIMIT, MAX_LIMIT),
  };
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength).replace(/-+$/g, "") : undefined;
}

function compactText(value: string | undefined, maxLength = 320): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trim()}...` : text;
}

function parseDate(value: string | null | undefined, fallback = "1970-01-01T00:00:00.000Z"): string {
  if (!value) return fallback;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function carbonIntensityUrl(config: Config): URL {
  const base = new URL(config.apiUrl);
  if (config.from && config.to) {
    const path = base.pathname.replace(/\/+$/g, "");
    base.pathname = `${path}/${encodeURIComponent(config.from)}/${encodeURIComponent(config.to)}`;
  } else if (config.from) {
    const path = base.pathname.replace(/\/+$/g, "");
    base.pathname = `${path}/${encodeURIComponent(config.from)}`;
  }
  return base;
}

function intervalFromRaw(raw: RawCarbonIntensityInterval, index: number): CarbonIntensityInterval {
  const from = parseDate(raw.from, "1970-01-01T00:00:00.000Z");
  const to = parseDate(raw.to, from);
  return {
    from,
    to,
    forecast: raw.intensity?.forecast,
    actual: raw.intensity?.actual,
    index: raw.intensity?.index?.trim() || "unknown",
    raw,
  };
}

function intervalsFromResponse(response: CarbonIntensityResponse): CarbonIntensityInterval[] {
  return (response.data ?? []).map((raw, index) => intervalFromRaw(raw, index));
}

function encodePayload(interval: CarbonIntensityInterval): string {
  return Buffer.from(JSON.stringify(interval), "utf8").toString("base64url");
}

function decodePayload(payload: string): CarbonIntensityInterval {
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as CarbonIntensityInterval;
}

function intervalSubjectId(interval: CarbonIntensityInterval): string {
  return `${SUBJECT_KIND}:${encodeURIComponent(interval.from)}:${encodeURIComponent(interval.to)}:${encodePayload(interval)}`;
}

function parseIntervalSubjectId(id: string): CarbonIntensityInterval {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const parts = raw.split(":");
  if (parts.length < 3) throw new Error(`expected id '${SUBJECT_KIND}:<from>:<to>:<payload>', got '${id}'`);
  const payload = parts.slice(2).join(":");
  if (!payload) throw new Error(`expected id '${SUBJECT_KIND}:<from>:<to>:<payload>', got '${id}'`);
  return decodePayload(payload);
}

function titleFromInterval(interval: CarbonIntensityInterval): string {
  return `GB carbon intensity ${interval.index} ${interval.from}`;
}

function nativeStatus(interval: CarbonIntensityInterval): string {
  return normalized(interval.index) ?? "unknown";
}

function statusFromInterval(_interval: CarbonIntensityInterval): SubjectStatus {
  return "done";
}

function priorityFromInterval(interval: CarbonIntensityInterval): number {
  const status = nativeStatus(interval);
  if (status === "very-high" || status === "high") return 3;
  if (status === "moderate") return 2;
  return 1;
}

function labelsFromInterval(interval: CarbonIntensityInterval): string[] {
  const labels = new Set<string>(["uk", "gb", "carbon-intensity", "electricity", `status:${nativeStatus(interval)}`]);
  labels.add(`index:${nativeStatus(interval)}`);
  if (interval.actual !== undefined && interval.actual !== null) labels.add("actual");
  if (interval.forecast !== undefined && interval.forecast !== null) labels.add("forecast");
  return [...labels];
}

function subjectFromInterval(interval: CarbonIntensityInterval): Subject {
  const description = compactText([`Forecast: ${interval.forecast ?? "n/a"} gCO2/kWh`, `Actual: ${interval.actual ?? "n/a"} gCO2/kWh`, `Window: ${interval.from} to ${interval.to}`].join(". "));
  return {
    id: intervalSubjectId(interval),
    kind: SUBJECT_KIND,
    title: titleFromInterval(interval),
    description,
    status: statusFromInterval(interval),
    created_at: interval.from,
    updated_at: interval.to,
    labels: labelsFromInterval(interval),
    assignee: undefined,
    url: "https://carbonintensity.org.uk/",
    native_status: nativeStatus(interval),
    priority: priorityFromInterval(interval),
    custom: {
      from: interval.from,
      to: interval.to,
      forecast: interval.forecast,
      actual: interval.actual,
      index: interval.index,
      raw: interval.raw,
    },
  };
}

function matchesConfiguredFilters(config: Config, interval: CarbonIntensityInterval): boolean {
  if (config.index && normalized(config.index) !== nativeStatus(interval)) return false;
  if (config.query) {
    const needle = config.query.toLowerCase();
    const haystack = [interval.from, interval.to, interval.index, interval.forecast, interval.actual].join(" ").toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function matchesFilters(config: Config, interval: CarbonIntensityInterval, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, interval)) return false;
  const subject = subjectFromInterval(interval);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function sortIntervals(intervals: CarbonIntensityInterval[]): CarbonIntensityInterval[] {
  return [...intervals].sort((left, right) => new Date(right.from).getTime() - new Date(left.from).getTime() || nativeStatus(left).localeCompare(nativeStatus(right)));
}

function listWindow<T>(items: T[], params: SubjectListParams, fallbackLimit: number): { items: T[]; nextCursor: string | null } {
  const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
  const requestedLimit = params.limit && Number.isFinite(params.limit) && params.limit > 0 ? Math.trunc(params.limit) : fallbackLimit;
  const limit = Math.min(requestedLimit, fallbackLimit);
  const page = items.slice(offset, offset + limit);
  const nextOffset = offset + page.length;
  return { items: page, nextCursor: nextOffset < items.length ? String(nextOffset) : null };
}

class UkCarbonIntensityClient {
  constructor(private readonly config: Config) {}

  async requestJson(url: URL): Promise<CarbonIntensityResponse> {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Carbon Intensity API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    const parsed = JSON.parse(text) as CarbonIntensityResponse;
    if (!Array.isArray(parsed.data)) throw new Error("Carbon Intensity API returned a payload without a data array");
    return parsed;
  }

  async list(): Promise<CarbonIntensityInterval[]> {
    const intervals = intervalsFromResponse(await this.requestJson(carbonIntensityUrl(this.config)));
    return sortIntervals(intervals.filter((interval) => matchesConfiguredFilters(this.config, interval)));
  }

  async get(id: string): Promise<CarbonIntensityInterval> {
    return parseIntervalSubjectId(id);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: UkCarbonIntensityClient; config: Config } | null = null;
  const runtime = (): { client: UkCarbonIntensityClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new UkCarbonIntensityClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const intervals = (await client.list()).filter((interval) => matchesFilters(config, interval, params));
      const page = listWindow(intervals, params, config.limit);
      return {
        subjects: page.items.map(subjectFromInterval),
        next_cursor: page.nextCursor,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromInterval(await client.get(params.id));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: true,
        native_status_values: ["very-low", "low", "moderate", "high", "very-high", "unknown"],
        status_dispatch_hints: [
          { native_status: "very-low", status: "done" },
          { native_status: "low", status: "done" },
          { native_status: "moderate", status: "done" },
          { native_status: "high", status: "done" },
          { native_status: "very-high", status: "done" },
          { native_status: "unknown", status: "done" },
        ],
        custom_fields: ["from", "to", "forecast", "actual", "index", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  UkCarbonIntensityClient,
  carbonIntensityUrl,
  intervalFromRaw,
  intervalSubjectId,
  intervalsFromResponse,
  labelsFromInterval,
  listWindow,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseDate,
  parseIntervalSubjectId,
  priorityFromInterval,
  sortIntervals,
  statusFromInterval,
  subjectFromInterval,
  titleFromInterval,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "UK Carbon Intensity subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "UK_CARBON_INTENSITY_API_URL", description: `Optional Carbon Intensity API URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "UK_CARBON_INTENSITY_FROM", description: "Optional start datetime for historical or forecast intervals.", required: false },
    { name: "UK_CARBON_INTENSITY_TO", description: "Optional end datetime for interval queries. Used only with UK_CARBON_INTENSITY_FROM.", required: false },
    { name: "UK_CARBON_INTENSITY_QUERY", description: "Optional local text query over timestamps, forecast, actual, and index.", required: false },
    { name: "UK_CARBON_INTENSITY_INDEX", description: "Optional local intensity index filter such as low, moderate, high, or very high.", required: false },
    { name: "UK_CARBON_INTENSITY_LIMIT", description: `Optional list page size from 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`, required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
